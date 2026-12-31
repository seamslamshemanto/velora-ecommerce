/* ==========================================================================
   VELORA FULL-STACK CLIENT APPLICATION
   ========================================================================== */
(() => {
  'use strict';

  const STORAGE_KEYS = {
    CART: 'velora_cart_v1',
    WISHLIST: 'velora_wishlist_v1',
    PROMO: 'velora_promo_v1',
    CUSTOMER_ORDERS: 'velora_customer_orders_v1'
  };

  const PROMO_CODES = {
    VELORA10: { rate: 0.10, label: 'VELORA10 (10% Off)' },
    WELCOME20: { rate: 0.20, label: 'WELCOME20 (20% Off)' }
  };

  const FREE_SHIPPING_THRESHOLD = 150;
  const STANDARD_SHIPPING_FEE = 15;

  const FALLBACK_IMG =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='750' viewBox='0 0 600 750'%3E%3Crect width='600' height='750' fill='%23F3F1EC'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='Georgia, serif' font-size='28' fill='%23C5A059'%3EVELORA%3C/text%3E%3C/svg%3E";

  const state = {
    products: [],
    cart: [],
    wishlist: [],
    adminOrders: [],
    customerOrders: [],
    promoCode: null,
    session: { isAdmin: false, email: null },
    config: { stripeEnabled: false, smtpEnabled: false },
    filters: {
      category: 'All',
      search: '',
      maxPrice: 1500,
      sort: 'featured'
    },
    activeView: 'storefront',
    checkout: {
      step: 1,
      shipping: {},
      paymentMethod: 'cod',
      lastOrder: null
    }
  };

  // --------------------------------------------------------------------------
  // 1. API & STORAGE HELPERS
  // --------------------------------------------------------------------------
  async function api(url, options = {}) {
    const isFormData = options.body instanceof FormData;
    const headers = isFormData
      ? options.headers || {}
      : { 'Content-Type': 'application/json', ...(options.headers || {}) };

    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function loadLocalPrefs() {
    try {
      const savedCart = JSON.parse(localStorage.getItem(STORAGE_KEYS.CART));
      state.cart = Array.isArray(savedCart) ? savedCart : [];

      const savedWishlist = JSON.parse(localStorage.getItem(STORAGE_KEYS.WISHLIST));
      state.wishlist = Array.isArray(savedWishlist) ? savedWishlist : [];

      const savedPromo = localStorage.getItem(STORAGE_KEYS.PROMO);
      state.promoCode = savedPromo && PROMO_CODES[savedPromo] ? savedPromo : null;

      const savedCustOrders = JSON.parse(localStorage.getItem(STORAGE_KEYS.CUSTOMER_ORDERS));
      state.customerOrders = Array.isArray(savedCustOrders) ? savedCustOrders : [];
    } catch {
      state.cart = [];
      state.wishlist = [];
    }
  }

  function saveCart() {
    localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(state.cart));
  }
  function saveWishlist() {
    localStorage.setItem(STORAGE_KEYS.WISHLIST, JSON.stringify(state.wishlist));
  }
  function savePromo() {
    if (state.promoCode) localStorage.setItem(STORAGE_KEYS.PROMO, state.promoCode);
    else localStorage.removeItem(STORAGE_KEYS.PROMO);
  }
  function saveCustomerOrders() {
    localStorage.setItem(STORAGE_KEYS.CUSTOMER_ORDERS, JSON.stringify(state.customerOrders));
  }

  // --------------------------------------------------------------------------
  // 2. FORMATTING & UI UTILITIES
  // --------------------------------------------------------------------------
  function formatPrice(amount) {
    return '$' + Number(amount || 0).toLocaleString('en-US', {
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  function formatMoneyExact(amount) {
    return '$' + Number(amount || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function getProductById(id) {
    return state.products.find((p) => p.id === id);
  }

  function showToast(message, type = 'default') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button style="color:rgba(255,255,255,0.7); font-size:1.1rem; line-height:1;" aria-label="Dismiss">&times;</button>
    `;
    const dismiss = () => {
      toast.classList.add('leaving');
      setTimeout(() => toast.remove(), 280);
    };
    toast.querySelector('button').addEventListener('click', dismiss);
    container.appendChild(toast);
    setTimeout(dismiss, 3400);
  }

  // --------------------------------------------------------------------------
  // 3. OVERLAYS, DRAWERS & MODALS
  // --------------------------------------------------------------------------
  const backdrop = document.getElementById('overlayBackdrop');

  function closeAllOverlays() {
    document.querySelectorAll('.drawer.open').forEach((d) => d.classList.remove('open'));
    document.querySelectorAll('.modal-wrap.open').forEach((m) => m.classList.remove('open'));
    backdrop.classList.remove('open');
    document.body.classList.remove('no-scroll');
  }

  function openDrawer(id) {
    closeAllOverlays();
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    backdrop.classList.add('open');
    document.body.classList.add('no-scroll');
  }

  function openModal(id) {
    closeAllOverlays();
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    backdrop.classList.add('open');
    document.body.classList.add('no-scroll');
  }

  backdrop.addEventListener('click', closeAllOverlays);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllOverlays();
  });
  document.querySelectorAll('[data-close-drawer]').forEach((b) => b.addEventListener('click', closeAllOverlays));
  document.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeAllOverlays));

  // --------------------------------------------------------------------------
  // 4. PRODUCT GRID & FILTERING
  // --------------------------------------------------------------------------
  function getFilteredProducts() {
    const { category, search, maxPrice, sort } = state.filters;
    const q = search.trim().toLowerCase();

    const list = state.products.filter((p) => {
      const matchCat = category === 'All' || p.category === category;
      const matchPrice = Number(p.price) <= Number(maxPrice);
      const matchSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCat && matchPrice && matchSearch;
    });

    switch (sort) {
      case 'price-asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        list.sort((a, b) => b.price - a.price);
        break;
      case 'rating':
        list.sort((a, b) => b.rating - a.rating);
        break;
      case 'newest':
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        break;
      default:
        list.sort((a, b) => {
          const score = (x) => (x.badge === 'Bestseller' ? 2 : x.badge === 'New' ? 1 : 0);
          return score(b) - score(a);
        });
    }
    return list;
  }

  function renderBadgeHtml(product) {
    const badges = [];
    if (product.badge) {
      const cls =
        product.badge === 'New'
          ? 'badge-new'
          : product.badge === 'Bestseller'
          ? 'badge-bestseller'
          : product.badge === 'Sale'
          ? 'badge-sale'
          : 'badge-limited';
      badges.push(`<span class="badge ${cls}">${escapeHtml(product.badge)}</span>`);
    }
    if (product.stock > 0 && product.stock <= 5) {
      badges.push('<span class="badge badge-low">Low Stock</span>');
    }
    return badges.join('');
  }

  let cardObserver = null;
  function observeProductCards() {
    const cards = document.querySelectorAll('.product-card');
    if (!('IntersectionObserver' in window)) {
      cards.forEach((c) => c.classList.add('revealed'));
      return;
    }
    if (cardObserver) cardObserver.disconnect();
    cardObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry, idx) => {
          if (entry.isIntersecting) {
            setTimeout(() => entry.target.classList.add('revealed'), (idx % 4) * 55);
            cardObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    cards.forEach((c) => cardObserver.observe(c));
  }

  function renderProductGrid() {
    const grid = document.getElementById('productGrid');
    const countEl = document.getElementById('resultsCount');
    const items = getFilteredProducts();

    countEl.textContent = `Showing ${items.length} ${items.length === 1 ? 'piece' : 'pieces'}`;

    if (!items.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <h3>No pieces match your selection</h3>
          <p>Try adjusting your price range, search terms, or category filter.</p>
          <button class="btn btn-outline btn-sm" id="clearFiltersBtn">Reset Filters</button>
        </div>
      `;
      document.getElementById('clearFiltersBtn').addEventListener('click', () => {
        state.filters = { category: 'All', search: '', maxPrice: 1500, sort: 'featured' };
        syncFilterControlsUI();
        renderProductGrid();
      });
      return;
    }

    grid.innerHTML = items
      .map((p) => {
        const isWishlisted = state.wishlist.includes(p.id);
        const stockClass = p.stock === 0 ? 'stock-out' : p.stock <= 5 ? 'stock-low' : 'stock-in';
        const stockText = p.stock === 0 ? 'Out of Stock' : p.stock <= 5 ? `Only ${p.stock} left` : 'In Stock';

        return `
          <article class="product-card" data-product-id="${escapeHtml(p.id)}">
            <div class="product-media" data-qv="${escapeHtml(p.id)}">
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" loading="lazy" onerror="this.src='${FALLBACK_IMG}'" />
              <div class="product-badges">${renderBadgeHtml(p)}</div>
              <button class="wishlist-card-btn ${isWishlisted ? 'active' : ''}" data-wish="${escapeHtml(p.id)}" aria-label="Save to wishlist">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="${isWishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
              </button>
              <div class="quick-actions">
                <button class="qa-btn" data-qv="${escapeHtml(p.id)}">Quick View</button>
                <button class="qa-btn qa-primary" data-quick-add="${escapeHtml(p.id)}" ${p.stock === 0 ? 'disabled' : ''}>
                  ${p.stock === 0 ? 'Sold Out' : 'Add to Bag'}
                </button>
              </div>
            </div>
            <div class="product-info">
              <div class="product-meta-top">
                <span class="product-category">${escapeHtml(p.category)}</span>
                <span class="product-rating"><span class="star">&#9733;</span> ${Number(p.rating || 4.8).toFixed(1)}</span>
              </div>
              <h3 class="product-title" data-qv="${escapeHtml(p.id)}">${escapeHtml(p.title)}</h3>
              <div class="product-price-row">
                <div>
                  <span class="price-current">${formatPrice(p.price)}</span>
                  ${p.originalPrice && p.originalPrice > p.price ? `<span class="price-original">${formatPrice(p.originalPrice)}</span>` : ''}
                </div>
                <span class="stock-label ${stockClass}">${stockText}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    observeProductCards();
  }

  function syncFilterControlsUI() {
    document.querySelectorAll('#categoryPills .cat-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === state.filters.category);
    });
    document.querySelectorAll('#navLinks button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.navCat === state.filters.category);
    });
    document.getElementById('navSearchInput').value = state.filters.search;
    document.getElementById('priceRange').value = state.filters.maxPrice;
    document.getElementById('priceRangeValue').textContent = formatPrice(state.filters.maxPrice);
    document.getElementById('sortSelect').value = state.filters.sort;
  }

  // --------------------------------------------------------------------------
  // 5. QUICK VIEW MODAL
  // --------------------------------------------------------------------------
  function openQuickView(productId) {
    const p = getProductById(productId);
    if (!p) return;

    const sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes : ['One Size'];
    let selectedSize = sizes[0];
    let qty = 1;
    const isWish = state.wishlist.includes(p.id);
    const stockClass = p.stock === 0 ? 'stock-out' : p.stock <= 5 ? 'stock-low' : 'stock-in';
    const stockLabel = p.stock === 0 ? 'Out of Stock' : p.stock <= 5 ? `Low Stock (${p.stock} remaining)` : `In Stock (${p.stock} available)`;

    const container = document.getElementById('quickViewContent');
    container.innerHTML = `
      <div class="qv-image-box">
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" onerror="this.src='${FALLBACK_IMG}'" />
      </div>
      <div class="qv-details">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="product-category">${escapeHtml(p.category)}</span>
          <span class="product-rating"><span class="star">&#9733;</span> ${Number(p.rating || 4.8).toFixed(1)} (${p.reviews || 12} reviews)</span>
        </div>
        <h2 class="qv-title">${escapeHtml(p.title)}</h2>
        <div class="qv-price-row">
          <span class="qv-price">${formatPrice(p.price)}</span>
          ${p.originalPrice && p.originalPrice > p.price ? `<span class="price-original">${formatPrice(p.originalPrice)}</span>` : ''}
          ${p.badge ? `<span class="badge badge-bestseller">${escapeHtml(p.badge)}</span>` : ''}
        </div>
        <p class="qv-desc">${escapeHtml(p.description)}</p>
        ${p.color ? `<div class="variant-group"><span class="variant-label">Finish / Color: <strong style="color:var(--text-obsidian);">${escapeHtml(p.color)}</strong></span></div>` : ''}
        <div class="variant-group">
          <span class="variant-label">Select Size / Edition</span>
          <div class="size-options" id="qvSizeOptions">
            ${sizes.map((s, i) => `<button type="button" class="size-btn ${i === 0 ? 'active' : ''}" data-size="${escapeHtml(s)}">${escapeHtml(s)}</button>`).join('')}
          </div>
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:1rem;">
          <div class="qty-stepper">
            <button type="button" id="qvQtyDec" aria-label="Decrease">&minus;</button>
            <span id="qvQtyVal">1</span>
            <button type="button" id="qvQtyInc" aria-label="Increase">+</button>
          </div>
          <span class="stock-label ${stockClass}">${stockLabel}</span>
        </div>
        <div class="qv-actions">
          <button type="button" class="btn btn-primary" id="qvAddBtn" style="flex:1;" ${p.stock === 0 ? 'disabled' : ''}>
            ${p.stock === 0 ? 'Out of Stock' : 'Add to Bag'}
          </button>
          <button type="button" class="btn btn-outline" id="qvWishBtn">${isWish ? 'Saved' : 'Save'}</button>
        </div>
      </div>
    `;

    container.querySelectorAll('#qvSizeOptions .size-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('#qvSizeOptions .size-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedSize = btn.dataset.size;
      });
    });

    const qtyVal = document.getElementById('qvQtyVal');
    document.getElementById('qvQtyDec').addEventListener('click', () => {
      if (qty > 1) {
        qty--;
        qtyVal.textContent = qty;
      }
    });
    document.getElementById('qvQtyInc').addEventListener('click', () => {
      if (qty < p.stock) {
        qty++;
        qtyVal.textContent = qty;
      } else {
        showToast(`Only ${p.stock} in stock`, 'error');
      }
    });

    document.getElementById('qvAddBtn').addEventListener('click', () => {
      addToCart(p.id, selectedSize, qty);
      closeAllOverlays();
      openDrawer('cartDrawer');
    });

    const qvWishBtn = document.getElementById('qvWishBtn');
    qvWishBtn.addEventListener('click', () => {
      toggleWishlist(p.id);
      qvWishBtn.textContent = state.wishlist.includes(p.id) ? 'Saved' : 'Save';
    });

    openModal('quickViewModal');
  }

  // --------------------------------------------------------------------------
  // 6. CART & WISHLIST
  // --------------------------------------------------------------------------
  function addToCart(productId, size = null, quantity = 1) {
    const product = getProductById(productId);
    if (!product || product.stock <= 0) {
      showToast('This piece is currently out of stock.', 'error');
      return;
    }
    const chosenSize = size || (product.sizes && product.sizes[0]) || 'One Size';
    const existing = state.cart.find((item) => item.productId === productId && item.size === chosenSize);
    const currentQty = existing ? existing.quantity : 0;

    if (currentQty + quantity > product.stock) {
      showToast(`Maximum available stock (${product.stock}) reached.`, 'error');
      return;
    }

    if (existing) existing.quantity += quantity;
    else state.cart.push({ productId, size: chosenSize, quantity });

    saveCart();
    updateHeaderBadges();
    renderCartDrawer();
    showToast(`${product.title} added to bag`, 'success');
  }

  function updateCartQty(index, delta) {
    const item = state.cart[index];
    if (!item) return;
    const product = getProductById(item.productId);
    const nextQty = item.quantity + delta;
    if (nextQty <= 0) state.cart.splice(index, 1);
    else if (product && nextQty > product.stock) {
      showToast(`Only ${product.stock} available in stock.`, 'error');
      return;
    } else item.quantity = nextQty;

    saveCart();
    updateHeaderBadges();
    renderCartDrawer();
  }

  function removeCartItem(index) {
    state.cart.splice(index, 1);
    saveCart();
    updateHeaderBadges();
    renderCartDrawer();
  }

  function calculateCartTotals() {
    let subtotal = 0;
    state.cart.forEach((item) => {
      const p = getProductById(item.productId);
      if (p) subtotal += p.price * item.quantity;
    });
    const promo = state.promoCode ? PROMO_CODES[state.promoCode] : null;
    const discount = promo ? subtotal * promo.rate : 0;
    const discountedSubtotal = Math.max(0, subtotal - discount);
    const shipping = subtotal === 0 ? 0 : subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
    const total = discountedSubtotal + shipping;
    return { subtotal, discount, shipping, total };
  }

  function renderCartDrawer() {
    const body = document.getElementById('cartItemsBody');
    const footer = document.getElementById('cartFooter');
    const shippingText = document.getElementById('shippingText');
    const shippingFill = document.getElementById('shippingFill');

    state.cart = state.cart.filter((item) => Boolean(getProductById(item.productId)));
    const { subtotal, discount, shipping, total } = calculateCartTotals();

    const progressPct = Math.min(100, (subtotal / FREE_SHIPPING_THRESHOLD) * 100);
    shippingFill.style.width = `${progressPct}%`;
    if (subtotal >= FREE_SHIPPING_THRESHOLD) {
      shippingFill.classList.add('unlocked');
      shippingText.innerHTML = '<strong>Complimentary Express Shipping</strong> unlocked';
    } else {
      shippingFill.classList.remove('unlocked');
      shippingText.innerHTML = `Add <strong>${formatMoneyExact(FREE_SHIPPING_THRESHOLD - subtotal)}</strong> for complimentary express shipping`;
    }

    if (!state.cart.length) {
      body.innerHTML = `
        <div style="text-align:center; padding: 3.5rem 1rem; color: var(--text-slate);">
          <p class="serif" style="font-size:1.25rem; color:var(--text-obsidian); margin-bottom:0.5rem;">Your bag is empty</p>
          <p style="font-size:0.875rem; margin-bottom:1.5rem;">Explore our curated collection to add pieces.</p>
          <button class="btn btn-outline btn-sm" id="cartContinueBtn">Discover Collection</button>
        </div>
      `;
      document.getElementById('cartContinueBtn').addEventListener('click', closeAllOverlays);
      footer.classList.add('hidden');
      return;
    }

    footer.classList.remove('hidden');
    body.innerHTML = state.cart
      .map((item, idx) => {
        const p = getProductById(item.productId);
        return `
          <div class="drawer-item">
            <img class="drawer-item-img" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" onerror="this.src='${FALLBACK_IMG}'" />
            <div class="drawer-item-info">
              <div class="drawer-item-title">${escapeHtml(p.title)}</div>
              <div class="drawer-item-variant">Edition: ${escapeHtml(item.size)} &middot; ${formatPrice(p.price)}</div>
              <div class="drawer-item-bottom">
                <div class="qty-stepper">
                  <button type="button" data-cart-dec="${idx}">&minus;</button>
                  <span>${item.quantity}</span>
                  <button type="button" data-cart-inc="${idx}">+</button>
                </div>
                <div style="text-align:right;">
                  <div style="font-weight:600; font-size:0.9rem;">${formatMoneyExact(p.price * item.quantity)}</div>
                  <button type="button" class="remove-link" data-cart-rem="${idx}">Remove</button>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const promoTag = document.getElementById('promoActiveTag');
    const promoDiscountRow = document.getElementById('cartDiscountRow');
    if (state.promoCode && PROMO_CODES[state.promoCode]) {
      promoTag.classList.remove('hidden');
      document.getElementById('promoActiveLabel').textContent = `Applied: ${PROMO_CODES[state.promoCode].label}`;
      promoDiscountRow.classList.remove('hidden');
      document.getElementById('cartDiscount').textContent = `-${formatMoneyExact(discount)}`;
    } else {
      promoTag.classList.add('hidden');
      promoDiscountRow.classList.add('hidden');
    }

    document.getElementById('cartSubtotal').textContent = formatMoneyExact(subtotal);
    document.getElementById('cartShipping').textContent = shipping === 0 ? 'Complimentary' : formatMoneyExact(shipping);
    document.getElementById('cartTotal').textContent = formatMoneyExact(total);
  }

  function toggleWishlist(productId) {
    const product = getProductById(productId);
    if (!product) return;
    const idx = state.wishlist.indexOf(productId);
    if (idx > -1) {
      state.wishlist.splice(idx, 1);
      showToast(`Removed ${product.title} from saved pieces`);
    } else {
      state.wishlist.push(productId);
      showToast(`Saved ${product.title} to wishlist`, 'success');
    }
    saveWishlist();
    updateHeaderBadges();
    renderProductGrid();
    renderWishlistDrawer();
  }

  function renderWishlistDrawer() {
    const body = document.getElementById('wishlistBody');
    state.wishlist = state.wishlist.filter((id) => Boolean(getProductById(id)));
    if (!state.wishlist.length) {
      body.innerHTML = `
        <div style="text-align:center; padding: 3.5rem 1rem; color: var(--text-slate);">
          <p class="serif" style="font-size:1.25rem; color:var(--text-obsidian); margin-bottom:0.5rem;">No saved pieces yet</p>
          <p style="font-size:0.875rem;">Tap the heart icon on any piece to curate your personal edit.</p>
        </div>
      `;
      return;
    }

    body.innerHTML = state.wishlist
      .map((id) => {
        const p = getProductById(id);
        return `
          <div class="drawer-item">
            <img class="drawer-item-img" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" onerror="this.src='${FALLBACK_IMG}'" />
            <div class="drawer-item-info">
              <div class="drawer-item-title">${escapeHtml(p.title)}</div>
              <div class="drawer-item-variant">${escapeHtml(p.category)} &middot; ${formatPrice(p.price)}</div>
              <div class="drawer-item-bottom" style="gap:0.5rem; margin-top:0.6rem;">
                <button type="button" class="btn btn-primary btn-sm" data-wish-move="${escapeHtml(p.id)}" ${p.stock === 0 ? 'disabled' : ''}>
                  ${p.stock === 0 ? 'Out of Stock' : 'Move to Bag'}
                </button>
                <button type="button" class="remove-link" data-wish-rem="${escapeHtml(p.id)}">Remove</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function updateHeaderBadges() {
    const cartTotalQty = state.cart.reduce((sum, i) => sum + i.quantity, 0);
    const cartBadge = document.getElementById('cartCountBadge');
    cartBadge.textContent = cartTotalQty;
    cartBadge.classList.toggle('empty', cartTotalQty === 0);

    const wishCount = state.wishlist.length;
    const wishBadge = document.getElementById('wishlistCountBadge');
    wishBadge.textContent = wishCount;
    wishBadge.classList.toggle('empty', wishCount === 0);

    document.getElementById('adminBadgeBtn').classList.toggle('hidden', !state.session.isAdmin);
  }

  // --------------------------------------------------------------------------
  // 7. MULTI-STEP CHECKOUT (LIVE SERVER + STRIPE CHECKOUT + COD)
  // --------------------------------------------------------------------------
  function openCheckout() {
    if (!state.cart.length) return;
    state.checkout = {
      step: 1,
      shipping: state.checkout.shipping || {},
      paymentMethod: state.config.stripeEnabled ? 'stripe' : 'cod',
      lastOrder: null
    };
    renderCheckout();
    openModal('checkoutModal');
  }

  function renderCheckout() {
    const body = document.getElementById('checkoutBody');
    const step = state.checkout.step;

    document.querySelectorAll('#checkoutSteps .step-pill').forEach((el) => {
      const s = Number(el.dataset.step);
      el.classList.toggle('active', s === step);
      el.classList.toggle('done', s < step);
    });

    const { subtotal, discount, shipping, total } = calculateCartTotals();

    if (step === 1) {
      const sh = state.checkout.shipping;
      body.innerHTML = `
        <h3 class="serif" style="font-size:1.35rem; margin-bottom:1.25rem;">Shipping Destination</h3>
        <form id="checkoutShippingForm">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Full Name *</label>
              <input type="text" class="form-control" name="fullName" value="${escapeHtml(sh.fullName || '')}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Email Address *</label>
              <input type="email" class="form-control" name="email" value="${escapeHtml(sh.email || '')}" required />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Phone Number *</label>
              <input type="tel" class="form-control" name="phone" value="${escapeHtml(sh.phone || '')}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Country *</label>
              <input type="text" class="form-control" name="country" value="${escapeHtml(sh.country || 'United States')}" required />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Street Address *</label>
            <input type="text" class="form-control" name="address" value="${escapeHtml(sh.address || '')}" required />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">City *</label>
              <input type="text" class="form-control" name="city" value="${escapeHtml(sh.city || '')}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Postal Code *</label>
              <input type="text" class="form-control" name="postal" value="${escapeHtml(sh.postal || '')}" required />
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:1.25rem;">
            <span style="font-size:0.875rem; color:var(--text-slate);">Order Total: <strong style="color:var(--text-obsidian);">${formatMoneyExact(total)}</strong></span>
            <button type="submit" class="btn btn-primary">Continue to Payment</button>
          </div>
        </form>
      `;

      document.getElementById('checkoutShippingForm').addEventListener('submit', (e) => {
        e.preventDefault();
        state.checkout.shipping = Object.fromEntries(new FormData(e.target).entries());
        state.checkout.step = 2;
        renderCheckout();
      });
    } else if (step === 2) {
      const method = state.checkout.paymentMethod;
      const stripeStatus = state.config.stripeEnabled ? 'Live Stripe Checkout' : 'Requires STRIPE_SECRET_KEY in .env';

      body.innerHTML = `
        <h3 class="serif" style="font-size:1.35rem; margin-bottom:1rem;">Payment Method</h3>
        <div class="payment-options">
          <div class="payment-card-opt ${method === 'stripe' ? 'active' : ''}" data-pay="stripe">
            <input type="radio" name="payMethod" ${method === 'stripe' ? 'checked' : ''} />
            <div>
              <strong style="font-size:0.875rem;">Stripe Card Checkout</strong>
              <div style="font-size:0.75rem; color:var(--text-slate);">${stripeStatus}</div>
            </div>
          </div>
          <div class="payment-card-opt ${method === 'cod' ? 'active' : ''}" data-pay="cod">
            <input type="radio" name="payMethod" ${method === 'cod' ? 'checked' : ''} />
            <div>
              <strong style="font-size:0.875rem;">Cash on Delivery</strong>
              <div style="font-size:0.75rem; color:var(--text-slate);">Pay our white-glove courier</div>
            </div>
          </div>
        </div>

        <form id="checkoutPaymentForm">
          <div style="background:var(--bg-alabaster); padding:1rem; border-radius:var(--radius-sm); margin-bottom:1.25rem; font-size:0.85rem;">
            <div class="summary-line"><span>Subtotal</span><span>${formatMoneyExact(subtotal)}</span></div>
            ${discount > 0 ? `<div class="summary-line discount"><span>Discount</span><span>-${formatMoneyExact(discount)}</span></div>` : ''}
            <div class="summary-line"><span>Shipping</span><span>${shipping === 0 ? 'Complimentary' : formatMoneyExact(shipping)}</span></div>
            <div class="summary-line total"><span>Total Due</span><span>${formatMoneyExact(total)}</span></div>
          </div>

          <div class="form-error hidden" id="checkoutError" style="margin-bottom:0.85rem;"></div>

          <div style="display:flex; justify-content:space-between; gap:1rem;">
            <button type="button" class="btn btn-outline" id="checkoutBackBtn">Back</button>
            <button type="submit" class="btn btn-primary" id="placeOrderBtn">
              ${method === 'stripe' ? 'Pay with Stripe' : 'Place Order'}
            </button>
          </div>
        </form>
      `;

      body.querySelectorAll('.payment-card-opt').forEach((opt) => {
        opt.addEventListener('click', () => {
          state.checkout.paymentMethod = opt.dataset.pay;
          renderCheckout();
        });
      });

      document.getElementById('checkoutBackBtn').addEventListener('click', () => {
        state.checkout.step = 1;
        renderCheckout();
      });

      document.getElementById('checkoutPaymentForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('placeOrderBtn');
        const errEl = document.getElementById('checkoutError');
        errEl.classList.add('hidden');
        btn.disabled = true;
        btn.textContent = 'Processing...';

        try {
          const result = await api('/api/orders/checkout', {
            method: 'POST',
            body: JSON.stringify({
              items: state.cart,
              customer: state.checkout.shipping,
              paymentMethod: state.checkout.paymentMethod,
              promoCode: state.promoCode
            })
          });

          if (result.checkoutUrl) {
            state.cart = [];
            state.promoCode = null;
            saveCart();
            savePromo();
            window.location.href = result.checkoutUrl;
            return;
          }

          const order = result.order;
          state.cart = [];
          state.promoCode = null;
          state.customerOrders.unshift(order);
          state.checkout.lastOrder = order;
          state.checkout.step = 3;

          saveCart();
          savePromo();
          saveCustomerOrders();

          await loadProducts();
          updateHeaderBadges();
          renderCartDrawer();
          renderCheckout();
          showToast(`Order ${order.id} placed successfully!`, 'success');
        } catch (err) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
          btn.disabled = false;
          btn.textContent = method === 'stripe' ? 'Pay with Stripe' : 'Place Order';
        }
      });
    } else if (step === 3 && state.checkout.lastOrder) {
      const order = state.checkout.lastOrder;
      body.innerHTML = `
        <div style="text-align:center; padding: 1.5rem 0.5rem;">
          <div style="width:54px; height:54px; border-radius:50%; background:var(--status-success-bg); color:var(--status-success); display:inline-flex; align-items:center; justify-content:center; margin-bottom:1rem; font-size:1.5rem;">&#10003;</div>
          <h3 class="serif" style="font-size:1.75rem; margin-bottom:0.4rem;">Order Confirmed</h3>
          <p style="color:var(--text-slate); font-size:0.9rem; margin-bottom:1.25rem;">
            Thank you, ${escapeHtml(order.customer.fullName)}. Your order has been saved and confirmation sent.
          </p>
          <div style="background:var(--bg-alabaster); border:1px solid var(--border-light); padding:1rem 1.25rem; border-radius:var(--radius-sm); text-align:left; margin-bottom:1.5rem; font-size:0.85rem;">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span style="color:var(--text-slate);">Order Reference</span>
              <strong>${escapeHtml(order.id)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span style="color:var(--text-slate);">Payment</span>
              <span>${escapeHtml(order.paymentMethod.toUpperCase())}</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span style="color:var(--text-slate);">Total</span>
              <strong>${formatMoneyExact(order.total)}</strong>
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="finishCheckoutBtn">Continue Shopping</button>
        </div>
      `;
      document.getElementById('finishCheckoutBtn').addEventListener('click', closeAllOverlays);
    }
  }

  // --------------------------------------------------------------------------
  // 8. ACCOUNT MODAL & SERVER-SIDE ADMIN AUTH
  // --------------------------------------------------------------------------
  function openAccountModal() {
    const container = document.getElementById('accountModalContent');

    if (state.session.isAdmin) {
      container.innerHTML = `
        <div style="text-align:center;">
          <span class="badge badge-bestseller" style="margin-bottom:0.75rem;">Administrator Active</span>
          <h3 class="serif" style="font-size:1.5rem; margin-bottom:0.4rem;">Velora Backoffice</h3>
          <p style="font-size:0.85rem; color:var(--text-slate); margin-bottom:1.5rem;">Signed in as ${escapeHtml(state.session.email)}</p>
          <div style="display:flex; flex-direction:column; gap:0.75rem;">
            <button class="btn btn-primary" id="modalGoAdminBtn">Open Admin Dashboard</button>
            <button class="btn btn-outline" id="modalAdminLogoutBtn">Sign Out</button>
          </div>
        </div>
      `;
      document.getElementById('modalGoAdminBtn').addEventListener('click', () => {
        closeAllOverlays();
        switchView('admin');
      });
      document.getElementById('modalAdminLogoutBtn').addEventListener('click', handleAdminLogout);
      openModal('accountModal');
      return;
    }

    const recentOrdersHtml = state.customerOrders.length
      ? state.customerOrders
          .slice(0, 3)
          .map(
            (o) => `
          <div style="display:flex; justify-content:space-between; padding:0.55rem 0; border-bottom:1px solid var(--border-light); font-size:0.8rem;">
            <div><strong>${escapeHtml(o.id)}</strong> &middot; ${o.items.length} item(s)</div>
            <div>${formatMoneyExact(o.total)} <span class="badge badge-success" style="margin-left:0.35rem;">${escapeHtml(o.status)}</span></div>
          </div>
        `
          )
          .join('')
      : '<p style="font-size:0.8rem; color:var(--text-muted);">No orders placed in this session yet.</p>';

    container.innerHTML = `
      <h3 class="serif" style="font-size:1.5rem; margin-bottom:0.35rem;">Account &amp; Atelier Access</h3>
      <p style="font-size:0.84rem; color:var(--text-slate); margin-bottom:1.25rem;">
        Sign in with administrator credentials to manage products, upload images, and view all customer orders.
      </p>

      <form id="loginForm" style="margin-bottom:1.5rem;">
        <div class="form-group">
          <label class="form-label" for="loginEmail">Email</label>
          <input type="email" class="form-control" id="loginEmail" placeholder="admin@velora.com" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="loginPassword">Password</label>
          <input type="password" class="form-control" id="loginPassword" placeholder="Enter password" required />
        </div>
        <div class="form-error hidden" id="loginError"></div>
        <button type="submit" class="btn btn-primary" style="width:100%; margin-top:0.4rem;">Sign In</button>
      </form>

      <div style="border-top:1px solid var(--border-light); padding-top:1rem;">
        <div style="font-size:0.75rem; font-weight:600; letter-spacing:0.08em; text-transform:uppercase; color:var(--text-slate); margin-bottom:0.5rem;">
          Your Recent Orders
        </div>
        ${recentOrdersHtml}
      </div>
    `;

    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const password = document.getElementById('loginPassword').value;
      const errEl = document.getElementById('loginError');
      errEl.classList.add('hidden');

      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password })
        });
        state.session = { isAdmin: true, email: res.user.email };
        updateHeaderBadges();
        closeAllOverlays();
        await switchView('admin');
        showToast('Welcome back, Administrator', 'success');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });

    openModal('accountModal');
  }

  async function handleAdminLogout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.session = { isAdmin: false, email: null };
    updateHeaderBadges();
    closeAllOverlays();
    switchView('storefront');
    showToast('Signed out of Admin Suite');
  }

  // --------------------------------------------------------------------------
  // 9. ADMIN DASHBOARD
  // --------------------------------------------------------------------------
  let adminPollTimer = null;

  async function switchView(view) {
    state.activeView = view;
    const storeEl = document.getElementById('storefrontView');
    const adminEl = document.getElementById('adminView');

    if (adminPollTimer) {
      clearInterval(adminPollTimer);
      adminPollTimer = null;
    }

    if (view === 'admin' && state.session.isAdmin) {
      storeEl.classList.add('hidden');
      adminEl.classList.remove('hidden');
      await loadAdminOrders();
      renderAdminDashboard();
      adminPollTimer = setInterval(async () => {
        if (state.activeView === 'admin' && state.session.isAdmin) {
          await loadAdminOrders();
          renderAdminDashboard();
        }
      }, 10000);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      adminEl.classList.add('hidden');
      storeEl.classList.remove('hidden');
    }
  }

  async function loadAdminOrders() {
    try {
      state.adminOrders = await api('/api/orders');
    } catch {
      state.adminOrders = [];
    }
  }

  function renderAdminDashboard() {
    const totalProducts = state.products.length;
    const inventoryValue = state.products.reduce((sum, p) => sum + p.price * p.stock, 0);
    const lowStockCount = state.products.filter((p) => p.stock <= 5).length;
    const totalRevenue = state.adminOrders.reduce((sum, o) => sum + o.total, 0);

    document.getElementById('adminKpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Total Products</div>
        <div class="kpi-value">${totalProducts}</div>
        <div class="kpi-sub">SQLite active SKUs</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Inventory Value</div>
        <div class="kpi-value">${formatPrice(inventoryValue)}</div>
        <div class="kpi-sub">Total retail stock valuation</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Low Stock Alerts</div>
        <div class="kpi-value" style="color:${lowStockCount > 0 ? 'var(--status-amber)' : 'var(--status-success)'};">${lowStockCount}</div>
        <div class="kpi-sub">Items with 5 or fewer units</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Orders &amp; Revenue</div>
        <div class="kpi-value">${formatPrice(totalRevenue)}</div>
        <div class="kpi-sub">${state.adminOrders.length} total order(s)</div>
      </div>
    `;

    const prodTbody = document.getElementById('adminProductsTbody');
    prodTbody.innerHTML = state.products
      .map((p) => {
        const stockBadge =
          p.stock === 0
            ? '<span class="badge badge-sale">Out of Stock</span>'
            : p.stock <= 5
            ? `<span class="badge badge-low">Low (${p.stock})</span>`
            : `<span class="badge badge-success">${p.stock} in stock</span>`;

        return `
          <tr>
            <td>
              <div class="admin-prod-cell">
                <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" onerror="this.src='${FALLBACK_IMG}'" />
                <div>
                  <div style="font-weight:600;">${escapeHtml(p.title)}</div>
                  <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(p.id)}</div>
                </div>
              </div>
            </td>
            <td>${escapeHtml(p.category)}</td>
            <td>
              <strong>${formatPrice(p.price)}</strong>
              ${p.originalPrice ? `<span class="price-original">${formatPrice(p.originalPrice)}</span>` : ''}
            </td>
            <td>${stockBadge}</td>
            <td>${p.badge ? `<span class="badge badge-bestseller">${escapeHtml(p.badge)}</span>` : '—'}</td>
            <td>
              <div style="display:flex; gap:0.5rem;">
                <button class="btn btn-outline btn-sm" data-admin-edit="${escapeHtml(p.id)}">Edit</button>
                <button class="btn btn-danger btn-sm" data-admin-del="${escapeHtml(p.id)}">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const ordersTbody = document.getElementById('adminOrdersTbody');
    if (!state.adminOrders.length) {
      ordersTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:2.5rem; color:var(--text-slate);">No customer orders have been placed yet.</td></tr>';
    } else {
      ordersTbody.innerHTML = state.adminOrders
        .map(
          (o) => `
          <tr>
            <td><strong>${escapeHtml(o.id)}</strong></td>
            <td>${new Date(o.date).toLocaleDateString()}</td>
            <td>
              <div><strong>${escapeHtml(o.customer.fullName)}</strong></div>
              <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(o.customer.email)} &middot; ${escapeHtml(o.customer.phone || '')}</div>
              <div style="font-size:0.72rem; color:var(--text-slate);">${escapeHtml(o.customer.address || '')}, ${escapeHtml(o.customer.city || '')} ${escapeHtml(o.customer.postal || '')}</div>
            </td>
            <td>${o.items.map((i) => `${i.quantity}&times; ${escapeHtml(i.title)}`).join('<br/>')}</td>
            <td><strong>${formatMoneyExact(o.total)}</strong></td>
            <td>
              <select class="sort-select" data-order-status="${escapeHtml(o.id)}">
                <option value="Processing" ${o.status === 'Processing' ? 'selected' : ''}>Processing</option>
                <option value="Shipped" ${o.status === 'Shipped' ? 'selected' : ''}>Shipped</option>
                <option value="Delivered" ${o.status === 'Delivered' ? 'selected' : ''}>Delivered</option>
              </select>
            </td>
          </tr>
        `
        )
        .join('');
    }
  }

  function openAdminProductModal(productId = null) {
    const form = document.getElementById('adminProductForm');
    form.reset();
    const preview = document.getElementById('prodImagePreview');

    if (productId) {
      const p = getProductById(productId);
      if (!p) return;
      document.getElementById('adminProductModalTitle').textContent = 'Edit Product';
      document.getElementById('prodIdInput').value = p.id;
      document.getElementById('prodTitleInput').value = p.title;
      document.getElementById('prodCategoryInput').value = p.category;
      document.getElementById('prodPriceInput').value = p.price;
      document.getElementById('prodOriginalPriceInput').value = p.originalPrice || '';
      document.getElementById('prodStockInput').value = p.stock;
      document.getElementById('prodBadgeInput').value = p.badge || '';
      document.getElementById('prodSizesInput').value = (p.sizes || []).join(', ');
      document.getElementById('prodColorInput').value = p.color || '';
      document.getElementById('prodImageInput').value = p.image;
      document.getElementById('prodDescInput').value = p.description;
      preview.innerHTML = `<img src="${escapeHtml(p.image)}" alt="Preview" onerror="this.src='${FALLBACK_IMG}'" />`;
    } else {
      document.getElementById('adminProductModalTitle').textContent = 'Add New Product';
      document.getElementById('prodIdInput').value = '';
      preview.textContent = 'Image preview will appear here';
    }
    openModal('adminProductModal');
  }

  function openConfirmModal(title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    const btn = document.getElementById('confirmActionBtn');
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', async () => {
      await onConfirm();
      closeAllOverlays();
    });
    openModal('confirmModal');
  }

  // --------------------------------------------------------------------------
  // 10. EVENT BINDINGS
  // --------------------------------------------------------------------------
  function bindEvents() {
    const navbar = document.getElementById('navbar');
    const heroBg = document.getElementById('heroBg');
    window.addEventListener('scroll', () => {
      navbar.classList.toggle('scrolled', window.scrollY > 12);
      if (heroBg && window.scrollY < window.innerHeight) {
        heroBg.style.transform = `translate3d(0, ${window.scrollY * 0.16}px, 0) scale(1.03)`;
      }
    });

    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
      document.getElementById('navLinks').classList.toggle('mobile-open');
    });

    document.getElementById('brandLogo').addEventListener('click', () => {
      if (state.activeView === 'admin') switchView('storefront');
    });

    const setCategory = (cat) => {
      if (state.activeView === 'admin') switchView('storefront');
      state.filters.category = cat;
      syncFilterControlsUI();
      renderProductGrid();
      document.getElementById('navLinks').classList.remove('mobile-open');
      document.getElementById('catalog').scrollIntoView({ behavior: 'smooth' });
    };

    document.querySelectorAll('#navLinks button').forEach((btn) => {
      btn.addEventListener('click', () => setCategory(btn.dataset.navCat));
    });
    document.querySelectorAll('#categoryPills .cat-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.category = btn.dataset.cat;
        syncFilterControlsUI();
        renderProductGrid();
      });
    });
    document.querySelectorAll('[data-footer-cat]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        setCategory(link.dataset.footerCat);
      });
    });

    document.getElementById('heroExploreBtn').addEventListener('click', () => {
      state.filters.category = 'All';
      state.filters.sort = 'newest';
      syncFilterControlsUI();
      renderProductGrid();
      document.getElementById('catalog').scrollIntoView({ behavior: 'smooth' });
    });

    const searchInput = document.getElementById('navSearchInput');
    const searchDropdown = document.getElementById('searchDropdown');

    searchInput.addEventListener('input', (e) => {
      const val = e.target.value;
      state.filters.search = val;
      renderProductGrid();

      const q = val.trim().toLowerCase();
      if (!q) {
        searchDropdown.classList.remove('open');
        return;
      }
      const matches = state.products
        .filter((p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
        .slice(0, 5);

      searchDropdown.innerHTML = matches.length
        ? matches
            .map(
              (p) => `
            <div class="search-dropdown-item" data-search-qv="${escapeHtml(p.id)}">
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" onerror="this.src='${FALLBACK_IMG}'" />
              <div>
                <div style="font-weight:500; font-size:0.85rem;">${escapeHtml(p.title)}</div>
                <div style="font-size:0.75rem; color:var(--text-slate);">${escapeHtml(p.category)} &middot; ${formatPrice(p.price)}</div>
              </div>
            </div>
          `
            )
            .join('')
        : '<div style="padding:1rem; font-size:0.82rem; color:var(--text-slate);">No matching pieces found.</div>';
      searchDropdown.classList.add('open');
    });

    searchDropdown.addEventListener('click', (e) => {
      const item = e.target.closest('[data-search-qv]');
      if (item) {
        searchDropdown.classList.remove('open');
        openQuickView(item.dataset.searchQv);
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.nav-search-wrap')) searchDropdown.classList.remove('open');
    });

    document.getElementById('priceRange').addEventListener('input', (e) => {
      state.filters.maxPrice = Number(e.target.value);
      document.getElementById('priceRangeValue').textContent = formatPrice(state.filters.maxPrice);
      renderProductGrid();
    });

    document.getElementById('sortSelect').addEventListener('change', (e) => {
      state.filters.sort = e.target.value;
      renderProductGrid();
    });

    document.getElementById('productGrid').addEventListener('click', (e) => {
      const wishBtn = e.target.closest('[data-wish]');
      if (wishBtn) {
        e.stopPropagation();
        toggleWishlist(wishBtn.dataset.wish);
        return;
      }
      const addBtn = e.target.closest('[data-quick-add]');
      if (addBtn) {
        e.stopPropagation();
        addToCart(addBtn.dataset.quickAdd);
        return;
      }
      const qvEl = e.target.closest('[data-qv]');
      if (qvEl) openQuickView(qvEl.dataset.qv);
    });

    document.getElementById('cartNavBtn').addEventListener('click', () => {
      renderCartDrawer();
      openDrawer('cartDrawer');
    });
    document.getElementById('wishlistNavBtn').addEventListener('click', () => {
      renderWishlistDrawer();
      openDrawer('wishlistDrawer');
    });
    document.getElementById('accountNavBtn').addEventListener('click', openAccountModal);
    document.getElementById('adminBadgeBtn').addEventListener('click', () => switchView('admin'));

    document.getElementById('cartItemsBody').addEventListener('click', (e) => {
      const inc = e.target.closest('[data-cart-inc]');
      if (inc) return updateCartQty(Number(inc.dataset.cartInc), 1);
      const dec = e.target.closest('[data-cart-dec]');
      if (dec) return updateCartQty(Number(dec.dataset.cartDec), -1);
      const rem = e.target.closest('[data-cart-rem]');
      if (rem) return removeCartItem(Number(rem.dataset.cartRem));
    });

    document.getElementById('promoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = document.getElementById('promoInput').value.trim().toUpperCase();
      if (PROMO_CODES[code]) {
        state.promoCode = code;
        savePromo();
        document.getElementById('promoInput').value = '';
        renderCartDrawer();
        showToast(`Promo ${code} applied`, 'success');
      } else {
        showToast('Invalid promo code. Try VELORA10 or WELCOME20.', 'error');
      }
    });

    document.getElementById('removePromoBtn').addEventListener('click', () => {
      state.promoCode = null;
      savePromo();
      renderCartDrawer();
      showToast('Promo code removed');
    });

    document.getElementById('openCheckoutBtn').addEventListener('click', openCheckout);

    document.getElementById('wishlistBody').addEventListener('click', (e) => {
      const moveBtn = e.target.closest('[data-wish-move]');
      if (moveBtn) {
        const id = moveBtn.dataset.wishMove;
        addToCart(id);
        state.wishlist = state.wishlist.filter((x) => x !== id);
        saveWishlist();
        updateHeaderBadges();
        renderProductGrid();
        renderWishlistDrawer();
        return;
      }
      const remBtn = e.target.closest('[data-wish-rem]');
      if (remBtn) toggleWishlist(remBtn.dataset.wishRem);
    });

    // Admin Controls
    document.getElementById('backToStoreBtn').addEventListener('click', () => switchView('storefront'));
    document.getElementById('adminLogoutBtn').addEventListener('click', handleAdminLogout);
    document.getElementById('openAddProductBtn').addEventListener('click', () => openAdminProductModal());

    document.getElementById('resetDemoDataBtn').addEventListener('click', () => {
      openConfirmModal(
        'Reset Demo Catalog?',
        'This will restore all 12 default luxury products in SQLite and clear custom catalog edits.',
        async () => {
          state.products = await api('/api/products/reset-demo', { method: 'POST' });
          renderProductGrid();
          renderAdminDashboard();
          showToast('Demo catalog restored', 'success');
        }
      );
    });

    document.querySelectorAll('.admin-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.adminTab;
        document.getElementById('adminProductsPanel').classList.toggle('hidden', target !== 'products');
        document.getElementById('adminOrdersPanel').classList.toggle('hidden', target !== 'orders');
      });
    });

    document.getElementById('adminProductsTbody').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-admin-edit]');
      if (editBtn) return openAdminProductModal(editBtn.dataset.adminEdit);

      const delBtn = e.target.closest('[data-admin-del]');
      if (delBtn) {
        const p = getProductById(delBtn.dataset.adminDel);
        if (!p) return;
        openConfirmModal(
          'Delete Product?',
          `Are you sure you want to permanently remove "${p.title}" from the database?`,
          async () => {
            await api(`/api/products/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
            state.products = state.products.filter((item) => item.id !== p.id);
            renderAdminDashboard();
            renderProductGrid();
            updateHeaderBadges();
            showToast(`Deleted "${p.title}"`, 'success');
          }
        );
      }
    });

    document.getElementById('adminOrdersTbody').addEventListener('change', async (e) => {
      const select = e.target.closest('[data-order-status]');
      if (select) {
        try {
          const updated = await api(`/api/orders/${encodeURIComponent(select.dataset.orderStatus)}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: select.value })
          });
          const idx = state.adminOrders.findIndex((o) => o.id === updated.id);
          if (idx > -1) state.adminOrders[idx] = updated;
          showToast(`Order ${updated.id} marked ${updated.status}`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    // Image file upload -> /api/upload
    document.getElementById('prodImageFileInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const fd = new FormData();
      fd.append('image', file);
      try {
        showToast('Uploading image...');
        const { url } = await api('/api/upload', { method: 'POST', body: fd });
        document.getElementById('prodImageInput').value = url;
        document.getElementById('prodImagePreview').innerHTML = `<img src="${escapeHtml(url)}" alt="Preview" />`;
        showToast('Image uploaded', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('prodImageInput').addEventListener('input', (e) => {
      const url = e.target.value.trim();
      const preview = document.getElementById('prodImagePreview');
      preview.innerHTML = url ? `<img src="${escapeHtml(url)}" alt="Preview" onerror="this.src='${FALLBACK_IMG}'" />` : 'Image preview will appear here';
    });

    document.getElementById('adminProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('prodIdInput').value;
      const payload = {
        title: document.getElementById('prodTitleInput').value.trim(),
        category: document.getElementById('prodCategoryInput').value,
        price: parseFloat(document.getElementById('prodPriceInput').value),
        originalPrice: document.getElementById('prodOriginalPriceInput').value
          ? parseFloat(document.getElementById('prodOriginalPriceInput').value)
          : null,
        stock: parseInt(document.getElementById('prodStockInput').value, 10),
        badge: document.getElementById('prodBadgeInput').value,
        sizes: document.getElementById('prodSizesInput').value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        color: document.getElementById('prodColorInput').value.trim() || 'Signature Finish',
        image: document.getElementById('prodImageInput').value.trim(),
        description: document.getElementById('prodDescInput').value.trim()
      };

      try {
        if (id) {
          const updated = await api(`/api/products/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          const idx = state.products.findIndex((p) => p.id === id);
          if (idx > -1) state.products[idx] = updated;
          showToast(`Updated "${updated.title}"`, 'success');
        } else {
          const created = await api('/api/products', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          state.products.unshift(created);
          showToast(`Added "${created.title}" to catalog`, 'success');
        }
        closeAllOverlays();
        renderAdminDashboard();
        renderProductGrid();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // --------------------------------------------------------------------------
  // 11. BOOTSTRAP
  // --------------------------------------------------------------------------
  async function loadProducts() {
    state.products = await api('/api/products');
  }

  async function init() {
    loadLocalPrefs();
    bindEvents();
    syncFilterControlsUI();

    try {
      const [products, authMe, config] = await Promise.all([
        api('/api/products'),
        api('/api/auth/me'),
        api('/api/orders/config')
      ]);
      state.products = products;
      state.session = { isAdmin: Boolean(authMe.isAdmin), email: authMe.user ? authMe.user.email : null };
      state.config = config;
    } catch (err) {
      showToast('Failed to load storefront data: ' + err.message, 'error');
    }

    updateHeaderBadges();
    renderProductGrid();
    renderCartDrawer();
    renderWishlistDrawer();

    // Handle Stripe Checkout return redirect
    const params = new URLSearchParams(window.location.search);
    const stripeSessionId = params.get('stripe_session_id');
    const stripeOrderId = params.get('order_id');
    if (stripeSessionId && stripeOrderId) {
      try {
        const { order } = await api(`/api/orders/stripe-verify?session_id=${encodeURIComponent(stripeSessionId)}&order_id=${encodeURIComponent(stripeOrderId)}`);
        state.customerOrders.unshift(order);
        saveCustomerOrders();
        state.checkout = { step: 3, shipping: order.customer, paymentMethod: 'stripe', lastOrder: order };
        renderCheckout();
        openModal('checkoutModal');
        window.history.replaceState({}, document.title, '/');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  }

  init();
})();
