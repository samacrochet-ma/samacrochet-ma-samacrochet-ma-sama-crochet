// ══════════════════════════════
//  CANVAS WOOL ANIMATION
// ══════════════════════════════
(function(){
  const canvas=document.getElementById('bgCanvas');
  const ctx=canvas.getContext('2d');
  let W,H,threads=[];
  function resize(){W=canvas.width=window.innerWidth;H=canvas.height=window.innerHeight;}
  resize();window.addEventListener('resize',resize);
  function Thread(){
    this.x=Math.random()*W;this.y=Math.random()*H;
    this.vx=(Math.random()-0.5)*0.6;this.vy=(Math.random()-0.5)*0.6;
    this.len=Math.random()*80+40;this.angle=Math.random()*Math.PI*2;
    this.va=(Math.random()-0.5)*0.015;
    this.color=['#0077cc','#38bdf8','#005fa3','#60a5fa'][Math.floor(Math.random()*4)];
    this.alpha=Math.random()*0.3+0.1;this.width=Math.random()*1.5+0.5;
  }
  Thread.prototype.draw=function(){
    ctx.save();ctx.translate(this.x,this.y);ctx.rotate(this.angle);
    ctx.beginPath();ctx.moveTo(-this.len/2,0);
    ctx.bezierCurveTo(-this.len/4,-12,this.len/4,12,this.len/2,0);
    ctx.strokeStyle=this.color;ctx.globalAlpha=this.alpha;
    ctx.lineWidth=this.width;ctx.lineCap='round';ctx.stroke();ctx.restore();
    this.x+=this.vx;this.y+=this.vy;this.angle+=this.va;
    if(this.x<-100)this.x=W+100;if(this.x>W+100)this.x=-100;
    if(this.y<-100)this.y=H+100;if(this.y>H+100)this.y=-100;
  };
  for(let i=0;i<35;i++)threads.push(new Thread());
  function loop(){ctx.clearRect(0,0,W,H);threads.forEach(t=>t.draw());requestAnimationFrame(loop);}
  loop();
})();

// ══════════════════════════════
//  BACKEND CONFIG
// ══════════════════════════════
const WHATSAPP_NUMBER = "212621091399";
const SHEET_API = "https://script.google.com/macros/s/AKfycbzfcUjM2ekudv67x5xHadCakXJdW_q2WPyfkEPoWNDU-toFu1fqZZaEDYTq25uQyhca/exec";
let useCloud = false;
let adminPassword = '';

const VALID_CATEGORIES = ['keychains','dolls','flowers','accessories'];

function normalizeCategory(rawCat, productName){
  let cat = String(rawCat || '').toLowerCase().trim().replace(/\s+/g,'');
  if (!VALID_CATEGORIES.includes(cat)) {
    console.warn('⚠️ تصنيف غير معروف للمنتج:', productName, '→ القيمة فالشيت:', JSON.stringify(rawCat));
    return 'accessories';
  }
  return cat;
}

// ══ تحميل المنتجات من Google Sheets ══
async function loadProductsFromCloud() {
  showSkeletons();
  try {
    const res = await fetch(SHEET_API + '?action=getProducts&_ts=' + Date.now(), { cache: 'no-store' });
    const data = await res.json();
    if (data.status === 'ok' && data.products && data.products.length > 0) {
      products = data.products.map(p => ({
        ...p,
        id:       Number(p.id),
        cat:      normalizeCategory(p.cat, p.name),
        price:    Number(p.price)    || 0,
        oldPrice: Number(p.oldPrice) || 0,
        stock:    Number(p.stock)    || 0,
        onSale:   (p.onsale === true || String(p.onsale).toLowerCase() === 'true'),
      }));
      useCloud = true;
      saveProducts();
    }
  } catch(e) { console.log('Cloud unavailable, using local data'); }
  renderFeatured();
  renderProducts();
}

// ══════════════════════════════
//  أدوات Stage 1 (Order ID + تتبع آمن)
// ══════════════════════════════
function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// طلب عام (بلا كلمة سر) عبر POST. كيرجع ديما object، حتى فحالة الخطأ.
async function publicApi(action, payload, timeoutMs) {
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 25000) : null;
  try {
    const res = await fetch(SHEET_API, {
      method: 'POST',
      body: JSON.stringify({ action, ...payload }),
      signal: ctrl ? ctrl.signal : undefined
    });
    return await res.json();
  } catch (e) {
    console.log('API error', action);
    return { status: 'error', message: 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let deliveryRates = [];
let deliveryRatesLoaded = false;
let deliveryRatesLoadPromise = null;

async function loadDeliveryRates(force) {
  if (deliveryRatesLoaded && !force) {
    syncDeliveryCityOptions();
    renderDeliveryRatesAdmin();
    updateCheckoutTotals();
    return deliveryRates;
  }
  if (deliveryRatesLoadPromise) return deliveryRatesLoadPromise;
  deliveryRatesLoadPromise = (async function () {
    try {
      const res = await fetch(SHEET_API + '?action=getDeliveryRates&_ts=' + Date.now(), { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || data.status !== 'ok' || !Array.isArray(data.rates)) throw new Error('delivery_rates_unavailable');
      deliveryRates = data.rates.map(r => ({
        city: String(r.city || '').trim(),
        fee: Number(r.fee),
        active: r.active === true || String(r.active).toLowerCase() === 'true'
      })).filter(r => r.city && Number.isFinite(r.fee) && r.fee >= 0);
      deliveryRatesLoaded = true;
      syncDeliveryCityOptions();
      renderDeliveryRatesAdmin();
      updateCheckoutTotals();
      return deliveryRates;
    } catch (e) {
      console.error('تعذر تحميل رسوم التوصيل:', e);
      const notice = document.getElementById('deliveryRateNotice');
      if (notice) notice.textContent = 'تعذر تحميل المدن والرسوم. تحققي من الاتصال ثم أعيدي المحاولة.';
      return null;
    } finally {
      deliveryRatesLoadPromise = null;
    }
  })();
  return deliveryRatesLoadPromise;
}

function syncDeliveryCityOptions() {
  const select = document.getElementById('ordCity');
  if (!select) return;
  const selected = select.value;
  const activeRates = deliveryRates.filter(r => r.active).slice().sort((a, b) => a.city.localeCompare(b.city, 'ar'));
  select.innerHTML = '<option value="">اختاري المدينة</option>' + activeRates.map(r =>
    `<option value="${escapeHtml(r.city)}">${escapeHtml(r.city)} — ${r.fee} درهم</option>`
  ).join('');
  if (activeRates.some(r => r.city === selected)) select.value = selected;
}

function selectedDeliveryRate() {
  const cityEl = document.getElementById('ordCity');
  const city = cityEl ? cityEl.value : '';
  return deliveryRates.find(r => r.active && r.city === city) || null;
}

function updateCheckoutTotals() {
  const subtotalEl = document.getElementById('checkoutItemsSubtotal');
  const feeEl = document.getElementById('checkoutDeliveryFee');
  const totalEl = document.getElementById('checkoutFinalTotal');
  if (!subtotalEl || !feeEl || !totalEl) return;
  const subtotal = cartTotal();
  const rate = selectedDeliveryRate();
  subtotalEl.textContent = subtotal;
  feeEl.textContent = rate ? `${rate.fee} درهم` : '—';
  totalEl.textContent = rate ? subtotal + rate.fee : '—';
  const notice = document.getElementById('deliveryRateNotice');
  if (notice) notice.textContent = rate
    ? 'رسوم تجريبية للموقع؛ سيتم اعتماد المبلغ المحسوب عند تسجيل الطلب.'
    : 'اختاري المدينة لعرض رسوم التوصيل التجريبية.';
}

function deliveryRateRowHtml(rate, i) {
  return `
    <tr class="delivery-rate-row">
      <td><input class="delivery-city-input" type="text" maxlength="60" value="${escapeHtml(rate.city)}" aria-label="اسم المدينة ${i + 1}"></td>
      <td><input class="delivery-fee-input" type="number" min="0" max="10000" step="1" value="${Number(rate.fee)}" aria-label="رسوم المدينة ${i + 1}"></td>
      <td><label class="delivery-active-label"><input class="delivery-active-input" type="checkbox" ${rate.active ? 'checked' : ''}> متاحة</label></td>
      <td><button type="button" class="action-btn del-action-btn" onclick="removeDeliveryRateRow(this)" aria-label="حذف المدينة">حذف</button></td>
    </tr>`;
}

function renderDeliveryRatesAdmin() {
  const body = document.getElementById('deliveryRatesTable');
  if (!body) return;
  body.innerHTML = deliveryRates.map((rate, i) => deliveryRateRowHtml(rate, i)).join('');
}

function addDeliveryRateRow() {
  // كنزيدو السطر مباشرة فالجدول (بلا ما نعاودو نرسمو الجدول)، باش التعديلات والحذف اللي ما تحفظاتش ما يضيعوش
  const body = document.getElementById('deliveryRatesTable');
  if (!body) return;
  body.insertAdjacentHTML('beforeend', deliveryRateRowHtml({ city: '', fee: 35, active: true }, body.children.length));
  const inputs = body.querySelectorAll('.delivery-city-input');
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function removeDeliveryRateRow(button) {
  const row = button.closest('.delivery-rate-row');
  if (row) row.remove();
}

async function saveDeliveryRatesAdmin() {
  const rows = Array.from(document.querySelectorAll('#deliveryRatesTable .delivery-rate-row'));
  const rates = rows.map(row => ({
    city: row.querySelector('.delivery-city-input').value.trim(),
    fee: Number(row.querySelector('.delivery-fee-input').value),
    active: row.querySelector('.delivery-active-input').checked
  }));
  const res = await apiCall('saveDeliveryRates', { rates });
  if (!res || res.status === 'error') {
    toast(res && res.message === 'delivery_city_required' ? 'أبقي مدينة واحدة متاحة على الأقل ❌' : 'تحققي من أسماء المدن والرسوم ثم أعيدي الحفظ ❌', 'danger');
    return;
  }
  deliveryRates = res.rates.map(r => ({ city: String(r.city), fee: Number(r.fee), active: !!r.active }));
  deliveryRatesLoaded = true;
  renderDeliveryRatesAdmin();
  syncDeliveryCityOptions();
  updateCheckoutTotals();
  toast('تم حفظ المدن ورسوم التوصيل ✓', 'success');
}

let orderInFlight = false;     // باش ما يتبعتش الطلب جوج مرات بالنقر المتكرر
let pendingClientRef = null;   // مرجع كيبقى هو نفسو إلا عاود الزبون المحاولة (باش ما يتسجلش جوج مرات)
let lastOrderWaUrl = '';

function newClientRef() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

function buildOrderWhatsAppMessage(o) {
  let msg = `🌸 *طلب جديد - SAMA CROCHET* 🌸\n\n`;
  if (o.orderId) msg += `🔖 *رقم الطلب:* ${o.orderId}\n\n`;
  msg += `👤 *الاسم:* ${o.name}\n📞 *الهاتف:* ${o.phone}\n🏙️ *المدينة:* ${o.city}\n📍 *العنوان:*\n${o.addr}\n`;
  if (o.coupon) msg += `🎟️ *كود الخصم:* ${o.coupon}\n`;
  if (o.notes) msg += `📝 *ملاحظات:* ${o.notes}\n`;
  msg += `\n🛍️ *المنتجات:*\n`;
  o.lines.forEach(it => { msg += `• ${it.name} × ${it.qty} = ${it.price * it.qty} درهم\n`; });
  const itemsSubtotal = Number.isFinite(Number(o.itemsSubtotal))
    ? Number(o.itemsSubtotal)
    : o.lines.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.qty) || 0), 0);
  const deliveryFee = Number(o.deliveryFee) || 0;
  if (o.pricingConfirmed === false) {
    msg += `\n\n🧾 *مجموع المنتجات التقديري: ${itemsSubtotal} درهم*`;
    msg += `\n🚚 *رسوم التوصيل التقديرية: ${deliveryFee} درهم*`;
    msg += `\n💰 *المجموع التقديري: ${Number(o.total) || itemsSubtotal + deliveryFee} درهم*`;
    msg += `\n\nالمرجو تأكيد الرسوم والمجموع النهائي عبر واتساب.`;
  } else {
    msg += `\n\n🧾 *مجموع المنتجات: ${itemsSubtotal} درهم*`;
    msg += `\n🚚 *رسوم التوصيل: ${deliveryFee} درهم*`;
    msg += `\n💰 *المجموع النهائي: ${o.total} درهم*`;
  }
  if (o.coupon) msg += ` (قبل تطبيق كود الخصم — سيتم تأكيد السعر النهائي معك)`;
  msg += `\n\nشكراً لثقتك بـ SAMA CROCHET ♡`;
  return msg;
}

function showOrderSuccess(orderId, waMessage, priceChanged, itemsSubtotal, deliveryFee, total) {
  document.getElementById('successOrderId').textContent = orderId;
  lastOrderWaUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waMessage)}`;
  document.getElementById('successWaBtn').href = lastOrderWaUrl;
  const note = document.getElementById('successNote');
  if (priceChanged) {
    note.textContent = `تم تحديث مجموع المنتجات إلى ${itemsSubtotal} درهم، ورسوم التوصيل ${deliveryFee} درهم. المجموع النهائي ${total} درهم.`;
    note.style.display = 'block';
  } else {
    note.style.display = 'none';
  }
  document.getElementById('orderSuccessModal').classList.add('show');
}

function copyOrderId(btn) {
  const id = document.getElementById('successOrderId').textContent;
  const done = () => {
    const old = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i> تنسخ';
    setTimeout(() => { btn.innerHTML = old; }, 1800);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(id).then(done).catch(() => toast('نسخيه بيديك: ' + id, ''));
  } else {
    toast('نسخيه بيديك: ' + id, '');
  }
}

function trackFromSuccess() {
  const id = document.getElementById('successOrderId').textContent;
  closeModal('orderSuccessModal');
  openTrackModal();
  useTrackId(id);
}

function handleOrderError(res, ctx) {
  const code = res && res.message;
  if (code === 'product_unavailable') {
    const it = cart.find(i => String(i.id) === String(res.productId));
    toast((it ? '"' + it.name + '"' : 'منتج فالسلة') + ' ما بقاش متوفر. حيديه من السلة وعاودي ❌', 'danger');
    return;
  }
  if (code === 'invalid_phone') { toast('رقم الهاتف ما صحيحش ❌', 'danger'); return; }
  if (code === 'invalid_city') { toast('اختاري مدينة متاحة من القائمة ❌', 'danger'); return; }
  if (code === 'invalid_input' || code === 'invalid_items') { toast('تأكدي من المعلومات وعاودي ❌', 'danger'); return; }
  if (code === 'busy') { toast('السيرفر مشغول، عاودي بعد ثواني ❌', 'danger'); return; }
  // مشكل فالاتصال أو السيرفر: كنعرضو واتساب كحل بديل (الطلب ما تسجلش فالموقع)
  if (confirm('ما قدرناش نسجلو الطلب دابا (مشكل فالاتصال).\nبغيتي تصيفطو مباشرة عبر واتساب؟')) {
    const rate = deliveryRates.find(r => r.active && r.city === ctx.city);
    const estimatedFee = rate ? rate.fee : 0;
    const estimatedSubtotal = cartTotal();
    const msg = buildOrderWhatsAppMessage({
      orderId: '', name: ctx.name, phone: ctx.phone, city: ctx.city, addr: ctx.addr,
      coupon: ctx.coupon, notes: ctx.notes,
      lines: cart.map(i => ({ name: i.name, qty: i.qty, price: i.price })),
      itemsSubtotal: estimatedSubtotal, deliveryFee: estimatedFee,
      total: estimatedSubtotal + estimatedFee, pricingConfirmed: false
    });
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank');
  }
}

// ══════════════════════════════
//  تحميل الطلبات (مع تشخيص فـ Console)
// ══════════════════════════════
function loadOrders(){
  loadOrdersFromSheet();
}

async function loadOrdersFromSheet() {
  const emptyEl = document.getElementById('ordersEmpty');
  const cardsEl = document.getElementById('ordersCards');
  try {
    emptyEl.style.display = 'block';
    cardsEl.style.display = 'none';
    adminOrdersCache = [];
    selectedOrderRows = new Set();
    const tb = document.getElementById('ordersToolbar');
    if (tb) tb.style.display = 'none';
    emptyEl.innerHTML = '<i class="fas fa-spinner fa-spin" style="font-size:2rem;margin-bottom:12px;display:block;opacity:0.6;color:var(--blue-main);"></i>جاري تحميل الطلبات...';

    const data = await apiCall('getOrders');   // POST + كلمة السر (الطلبات ما بقاتش عامة)

    if (data.status === 'ok' && Array.isArray(data.orders) && data.orders.length > 0) {
      renderOrdersTable(data.orders);
    } else if (data.status === 'ok') {
      emptyEl.innerHTML = '<i class="fas fa-inbox" style="font-size:3rem;opacity:0.3;margin-bottom:12px;display:block;"></i>لا توجد طلبات بعد';
    } else {
      console.error('❌ getOrders رجع status error:', data.message);
      emptyEl.innerHTML = '<i class="fas fa-exclamation-triangle" style="font-size:3rem;opacity:0.3;margin-bottom:12px;display:block;"></i>مشكل: ' + (data.message || 'غير معروف');
    }
  } catch(e) {
    console.error('❌ خطأ فـ loadOrdersFromSheet:', e);
    emptyEl.innerHTML = '<i class="fas fa-exclamation-triangle" style="font-size:3rem;opacity:0.3;margin-bottom:12px;display:block;"></i>مشكل فالاتصال: ' + e.message;
  }
}

const ORDER_STATUS_OPTIONS = ['قيد المعالجة','قيد التحضير','تم الشحن','تم التسليم','ملغى'];

function orderHasDeliveryFee(order) {
  return order.deliveryFee !== '' && order.deliveryFee !== null && order.deliveryFee !== undefined && Number.isFinite(Number(order.deliveryFee));
}

function orderItemsSubtotal(order) {
  try {
    const lines = Array.isArray(order.itemsJson) ? order.itemsJson : JSON.parse(String(order.itemsJson || ''));
    if (Array.isArray(lines) && lines.length) {
      return lines.reduce((sum, line) => sum + (Number(line.price) || 0) * (Number(line.qty) || 0), 0);
    }
  } catch (e) {}
  const total = Number(order.total) || 0;
  return Math.max(0, total - (orderHasDeliveryFee(order) ? Number(order.deliveryFee) || 0 : 0));
}

function statusBadgeClass(status){
  if(status==='تم التسليم') return 'done';
  if(status==='ملغى') return 'cancelled';
  return '';
}

function renderOrdersTable(list) {
  adminOrdersCache = Array.isArray(list) ? list : [];
  selectedOrderRows = new Set();
  const toolbar = document.getElementById('ordersToolbar');
  if (!list || !list.length) {
    document.getElementById('ordersEmpty').style.display = 'block';
    document.getElementById('ordersCards').style.display = 'none';
    if (toolbar) toolbar.style.display = 'none';
    return;
  }
  if (toolbar) toolbar.style.display = 'flex';
  updateOrderSelUI();
  document.getElementById('ordersEmpty').style.display = 'none';
  const wrap = document.getElementById('ordersCards');
  wrap.style.display = 'block';

  try {
    wrap.innerHTML = list.map((o, i) => {
      let itemsHTML = '';

      // معالجة آمنة لـ items لتفادي الخطأ
      try {
        if (typeof o.items === 'string') {
          itemsHTML = o.items.split('|').map(part => {
            const clean = part.trim();
            return clean ? `<li><span class="item-name">${escapeHtml(clean)}</span></li>` : '';
          }).join('');
        } else if (Array.isArray(o.items)) {
          itemsHTML = o.items.map(it => {
            if (typeof it === 'object' && it !== null) {
              return `<li><span class="item-name">${escapeHtml(it.name || '')}</span><span class="item-sub">${Number(it.qty) || 0} × ${Number(it.price) || 0} DH</span></li>`;
            }
            return `<li><span class="item-name">${escapeHtml(String(it))}</span></li>`;
          }).join('');
        } else if (o.items) {
          itemsHTML = `<li><span class="item-name">${escapeHtml(String(o.items))}</span></li>`;
        }
      } catch (errItems) {
        itemsHTML = `<li><span class="item-name">${escapeHtml(String(o.items || '—'))}</span></li>`;
      }

      const phoneClean = String(o.phone || '').replace(/[^0-9+]/g, '');
      const dateDisplay = escapeHtml(o.date || '—');
      const status = o.status || 'قيد المعالجة';
      const rowId = `orderStatus_${i}`;
      const rowNum = o._row || 0;

      return `
      <div class="order-card">
        <div class="order-card-header">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" class="ord-sel" ${rowNum ? '' : 'disabled'} onchange="toggleOrderSel(${rowNum},this.checked)" style="width:18px;height:18px;cursor:pointer;" aria-label="تحديد الطلب">
            <span class="order-num"${o.orderId ? ' dir="ltr"' : ''}>${o.orderId ? escapeHtml(o.orderId) : 'طلب #' + (list.length - i)}</span>
          </label>
          <span class="order-date"><i class="fas fa-calendar-alt" style="margin-left:5px;"></i>${dateDisplay}</span>
          <span class="order-total-badge">${Number(o.total) || 0} درهم</span>
        </div>
        <div class="order-status-row">
          <span class="track-status-pill ${statusBadgeClass(status)}" id="${rowId}_pill">${escapeHtml(status)}</span>
          <div class="order-status-edit">
            <select id="${rowId}_select">
              ${ORDER_STATUS_OPTIONS.map(s => `<option value="${s}" ${s === status ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <button class="status-save-btn" onclick="updateOrderStatusAdmin(${rowNum},'${rowId}',this)">
              <i class="fas fa-check"></i> حفظ
            </button>
            <button class="status-save-btn" style="background:#64748b;" title="طباعة / PDF" ${rowNum ? '' : 'disabled'} onclick="printOrder(${rowNum})">
              <i class="fas fa-print"></i> PDF
            </button>
          </div>
        </div>
        <div class="order-price-breakdown">
          <div><span>مجموع المنتجات</span><strong>${orderItemsSubtotal(o)} درهم</strong></div>
          <div><span>رسوم التوصيل</span><strong>${orderHasDeliveryFee(o) ? (Number(o.deliveryFee) || 0) + ' درهم' : 'غير مسجلة في الطلب القديم'}</strong></div>
          <div class="order-price-final"><span>المجموع النهائي</span><strong>${Number(o.total) || 0} درهم</strong></div>
        </div>
        <div class="order-card-body">
          <div class="order-info-block">
            <h5>معلومات الزبون</h5>
            <p><i class="fas fa-user" style="width:16px;color:var(--blue-main);"></i> ${escapeHtml(o.name || '—')}</p>
            <p><i class="fas fa-phone" style="width:16px;color:var(--blue-main);"></i> <a href="tel:${phoneClean}">${escapeHtml(o.phone || '—')}</a> &nbsp;•&nbsp; <a href="https://wa.me/${phoneClean.replace(/^0/, '212')}" target="_blank" rel="noopener"><i class="fab fa-whatsapp"></i> واتساب</a></p>
            <p><i class="fas fa-map-marker-alt" style="width:16px;color:var(--blue-main);"></i> ${escapeHtml(o.city || '—')}</p>
            <p style="color:var(--text-light);font-size:0.85rem;">${escapeHtml(o.address || '')}</p>
          </div>
          <div class="order-info-block">
            <h5>المنتجات المطلوبة</h5>
            <ul class="order-items-list">${itemsHTML || '<li>—</li>'}</ul>
          </div>
          ${o.notes ? `<div class="order-notes"><i class="fas fa-sticky-note" style="margin-left:6px;"></i><strong>ملاحظات:</strong> ${escapeHtml(o.notes)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
  } catch (err) {
    console.error('❌ خطأ فعرض الطلبات:', err);
    wrap.innerHTML = '<p style="color:var(--danger);text-align:center;padding:30px;">حدث خطأ أثناء عرض الطلبات.</p>';
  }
}

async function updateOrderStatusAdmin(row, rowId, btnEl){
  const select = document.getElementById(rowId+'_select');
  const newStatus = select.value;
  const originalHTML = btnEl.innerHTML;
  btnEl.disabled = true;
  btnEl.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';

  try {
    const res = await apiCall('updateOrderStatus', {row, status:newStatus});
    if (res && res.status !== 'error') {
      const pill = document.getElementById(rowId+'_pill');
      pill.textContent = newStatus;
      pill.className = 'track-status-pill ' + statusBadgeClass(newStatus);
      const cached = adminOrdersCache.find(x => x._row === row);
      if (cached) cached.status = newStatus;
      toast('تم تحديث حالة الطلب ✅','success');
    } else {
      toast('ماقدرناش نبدلو الحالة: ' + (res && res.message ? res.message : 'خطأ غير معروف') + ' ❌','danger');
    }
  } catch(e){
    toast('مشكل فالاتصال ❌','danger');
  } finally {
    btnEl.disabled = false;
    btnEl.innerHTML = originalHTML;
  }
}

// ══════════════════════════════
//  طباعة / تصدير PDF للطلبات (Feature 02)
//  كنستعملو طباعة المتصفح ("حفظ كـ PDF"): هادي هي الطريقة اللي كتعرض العربية صحيحة بلا مكتبات.
//  كيخدم من الطلبات اللي تحملو فالأدمين. ما كيبدل والو فـ Google Sheets.
// ══════════════════════════════
let adminOrdersCache = [];
let selectedOrderRows = new Set();

function toggleOrderSel(row, checked) {
  if (checked) selectedOrderRows.add(row); else selectedOrderRows.delete(row);
  updateOrderSelUI();
}

function toggleSelectAllOrders(checked) {
  selectedOrderRows = new Set();
  if (checked) adminOrdersCache.forEach(o => { if (o._row) selectedOrderRows.add(o._row); });
  document.querySelectorAll('#ordersCards .ord-sel').forEach(cb => { if (!cb.disabled) cb.checked = checked; });
  updateOrderSelUI();
}

function updateOrderSelUI() {
  const c = document.getElementById('ordSelCount');
  if (c) c.textContent = selectedOrderRows.size;
  const all = document.getElementById('ordSelAll');
  const selectable = adminOrdersCache.filter(o => o._row).length;
  if (all) all.checked = selectable > 0 && selectedOrderRows.size === selectable;
}

// المنتجات: من itemsJson (الطلبات الجداد) ولا من النص القديم "اسم x2 = 112dh | ..."
function parseOrderLines(o) {
  let lines = [];
  if (o.itemsJson) {
    try {
      const arr = JSON.parse(o.itemsJson);
      if (Array.isArray(arr)) {
        lines = arr.map(l => {
          const q = Number(l.qty) || 0, p = Number(l.price) || 0;
          return { name: String(l.name || ''), qty: q, unit: p, total: p * q };
        });
      }
    } catch (e) { lines = []; }
  }
  if (lines.length) return lines;

  if (Array.isArray(o.items)) {
    return o.items.map(it => {
      const q = Number(it && it.qty) || 0, p = Number(it && it.price) || 0;
      return { name: String(it && it.name !== undefined ? it.name : it), qty: q, unit: p, total: p * q };
    });
  }
  String(o.items || '').split('|').forEach(part => {
    const t = part.trim();
    if (!t) return;
    const m = t.match(/^(.*?)\s*x\s*(\d+)\s*=\s*([\d.,]+)\s*(?:dh|DH|درهم)?\s*$/);
    if (m) {
      const q = Number(m[2]);
      const tot = Number(m[3].replace(',', '.')) || 0;
      lines.push({ name: m[1].trim(), qty: q, unit: q ? tot / q : tot, total: tot });
    } else {
      lines.push({ name: t, qty: null, unit: null, total: null });
    }
  });
  return lines;
}

function orderForPrint(o) {
  const lines = parseOrderLines(o);
  const total = Number(o.total) || 0;
  const feeRaw = o.deliveryFee;
  const fee = (feeRaw !== '' && feeRaw != null && !isNaN(Number(feeRaw))) ? Number(feeRaw) : null;
  const sumLines = lines.reduce((s, l) => s + (l.total || 0), 0);
  return {
    orderId: o.orderId ? String(o.orderId) : '',
    row: o._row || 0,
    date: String(o.date || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim(),
    status: o.status || 'قيد المعالجة',
    name: String(o.name || ''),
    phone: String(o.phone || ''),
    city: String(o.city || ''),
    address: String(o.address || ''),
    notes: String(o.notes || ''),
    lines: lines,
    total: total,
    fee: fee,
    subtotal: fee !== null ? total - fee : (sumLines || total)
  };
}

const PRINT_CSS = `
@page{size:A4;margin:12mm;}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;}
body{font-family:'Tajawal','Segoe UI','Noto Naskh Arabic',Tahoma,Arial,sans-serif;color:#14263a;font-size:12.5px;line-height:1.55;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
small{color:#7a93a8;font-weight:400;font-size:.82em;}
.bar{position:sticky;top:0;z-index:5;background:#003d6b;color:#fff;padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between;font-size:14px;}
.bar button{background:#fff;color:#003d6b;border:none;border-radius:8px;padding:8px 18px;font-weight:700;cursor:pointer;font-family:inherit;font-size:14px;}
.page{padding:14px 18px;}
.slip{page-break-after:always;break-after:page;}
.slip:last-child{page-break-after:auto;break-after:auto;}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:3px solid #0077cc;padding-bottom:10px;margin-bottom:12px;}
.brand-name{font-size:24px;font-weight:800;color:#003d6b;letter-spacing:1px;}
.brand-sub{color:#5b7a95;font-size:11px;}
.idbox{text-align:left;direction:ltr;border:2px solid #0077cc;border-radius:10px;padding:6px 14px;background:#eaf6ff;}
.idbox .t{font-size:10px;color:#5b7a95;}
.idbox .v{font-size:20px;font-weight:800;letter-spacing:1.5px;color:#003d6b;}
.meta{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px;}
.meta>div{background:#f4f8fc;border:1px solid #d6e4f0;border-radius:8px;padding:6px 12px;}
.st{display:inline-block;white-space:nowrap;padding:1px 12px;border-radius:20px;background:#eaf6ff;color:#003d6b;font-weight:700;border:1px solid #b9d7ee;}
.st.done{background:#e6f9ed;border-color:#9ddbb4;color:#146c43;}
.st.cancel{background:#fdecec;border-color:#f3b4b4;color:#a12020;}
.box{border:1px solid #d6e4f0;border-radius:10px;padding:10px 14px;margin-bottom:12px;}
.box h4{margin:0 0 8px;font-size:13px;color:#003d6b;border-bottom:1px solid #e3edf6;padding-bottom:5px;}
.row{display:flex;gap:8px;margin:3px 0;}
.row .k{min-width:120px;color:#5b7a95;}
.row .val{font-weight:700;flex:1;word-break:break-word;}
table{width:100%;border-collapse:collapse;margin-bottom:12px;}
thead{display:table-header-group;}
tr{page-break-inside:avoid;break-inside:avoid;}
th{background:#eaf6ff;color:#003d6b;font-size:12px;text-align:right;padding:7px 8px;border:1px solid #cfe0ee;}
td{padding:7px 8px;border:1px solid #dbe7f1;vertical-align:top;}
th.n,td.n{text-align:center;white-space:nowrap;}
td.id{font-weight:700;white-space:nowrap;text-align:left;}
table.totals{width:48%;margin-right:auto;margin-left:0;}
table.totals td{font-weight:700;}
table.totals tr.grand td{background:#003d6b;color:#fff;font-size:14px;}
.note{color:#7a6a2f;background:#fff8e1;border:1px solid #f3dd9a;border-radius:8px;padding:6px 10px;margin-bottom:10px;font-size:11.5px;}
.foot{margin-top:14px;text-align:center;color:#5b7a95;font-size:11px;border-top:1px dashed #cfe0ee;padding-top:8px;}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px;}
@media print{.bar{display:none;}.page{padding:0;}}
`;

function pLbl(ar, en) { return `${ar} <small dir="ltr">${en}</small>`; }
function pMoney(n) { return `<bdi dir="ltr">${Math.round((Number(n) || 0) * 100) / 100} DH</bdi>`; }
function pStatus(s) {
  const cls = s === 'تم التسليم' ? ' done' : (s === 'ملغى' ? ' cancel' : '');
  return `<span class="st${cls}">${escapeHtml(s)}</span>`;
}

function slipHtml(p) {
  const e = escapeHtml;
  const idShown = p.orderId ? e(p.orderId) : '—';
  const legacy = p.orderId ? '' : `<div class="t" style="margin-top:2px;">${pLbl('طلب قديم بلا رقم', 'Legacy order')} · ${pLbl('سطر', 'Row')} ${p.row}</div>`;

  const itemsRows = p.lines.length ? p.lines.map((l, i) => l.qty === null
    ? `<tr><td class="n">${i + 1}</td><td colspan="4">${e(l.name)}</td></tr>`
    : `<tr><td class="n">${i + 1}</td><td>${e(l.name)}</td><td class="n">${l.qty}</td><td class="n">${pMoney(l.unit)}</td><td class="n">${pMoney(l.total)}</td></tr>`
  ).join('') : `<tr><td colspan="5" style="text-align:center;">—</td></tr>`;

  const feeCell = p.fee !== null ? pMoney(p.fee) : '—';
  const feeNote = p.fee === null
    ? `<div class="note">${pLbl('رسوم التوصيل غير مسجلة لهاد الطلب.', 'Delivery fee not recorded for this order.')}</div>` : '';

  return `<section class="slip">
  <div class="head">
    <div>
      <div class="brand-name" dir="ltr">SAMA CROCHET</div>
      <div class="brand-sub">${pLbl('منتجات كروشيه يدوية', 'Handmade crochet products')}</div>
    </div>
    <div class="idbox"><div class="t">${pLbl('رقم الطلب', 'Order ID')}</div><div class="v">${idShown}</div>${legacy}</div>
  </div>
  <div class="meta">
    <div>${pLbl('التاريخ', 'Date')}: <b><bdi dir="ltr">${e(p.date || '—')}</bdi></b></div>
    <div>${pLbl('الحالة', 'Status')}: ${pStatus(p.status)}</div>
  </div>
  <div class="box">
    <h4>${pLbl('معلومات الزبون', 'Customer')}</h4>
    <div class="row"><span class="k">${pLbl('الاسم', 'Name')}</span><span class="val">${e(p.name || '—')}</span></div>
    <div class="row"><span class="k">${pLbl('الهاتف', 'Phone')}</span><span class="val"><bdi dir="ltr">${e(p.phone || '—')}</bdi></span></div>
    <div class="row"><span class="k">${pLbl('المدينة', 'City')}</span><span class="val">${e(p.city || '—')}</span></div>
    <div class="row"><span class="k">${pLbl('العنوان', 'Address')}</span><span class="val">${e(p.address || '—')}</span></div>
    ${p.notes ? `<div class="row"><span class="k">${pLbl('ملاحظات', 'Notes')}</span><span class="val">${e(p.notes)}</span></div>` : ''}
  </div>
  <table>
    <thead><tr>
      <th class="n">#</th><th>${pLbl('المنتج', 'Product')}</th><th class="n">${pLbl('الكمية', 'Qty')}</th>
      <th class="n">${pLbl('الثمن', 'Unit price')}</th><th class="n">${pLbl('المجموع', 'Total')}</th>
    </tr></thead>
    <tbody>${itemsRows}</tbody>
  </table>
  ${feeNote}
  <table class="totals">
    <tr><td>${pLbl('المجموع الفرعي', 'Subtotal')}</td><td class="n">${pMoney(p.subtotal)}</td></tr>
    <tr><td>${pLbl('رسوم التوصيل', 'Delivery fee')}</td><td class="n">${feeCell}</td></tr>
    <tr class="grand"><td>${pLbl('الإجمالي', 'Total')}</td><td class="n">${pMoney(p.total)}</td></tr>
  </table>
  <div class="foot">${pLbl('شكرا لثقتكم بـ SAMA CROCHET', 'Thank you for choosing SAMA CROCHET')}</div>
</section>`;
}

function summaryHtml(ps) {
  const e = escapeHtml;
  const active = ps.filter(p => p.status !== 'ملغى');
  const sum = active.reduce((s, p) => s + p.total, 0);
  const counts = {};
  ps.forEach(p => { counts[p.status] = (counts[p.status] || 0) + 1; });

  const rows = ps.map((p, i) => {
    const itemsTxt = p.lines.map(l => e(l.name) + (l.qty ? '\u00A0×' + l.qty : '')).join('، ') || '—';
    const idCell = p.orderId ? e(p.orderId) : `— <small>(${pLbl('سطر', 'Row')} ${p.row})</small>`;
    return `<tr><td class="n">${i + 1}</td><td class="id" dir="ltr">${idCell}</td><td class="n"><bdi dir="ltr">${e(p.date || '—')}</bdi></td>
      <td>${e(p.city || '—')}</td><td>${itemsTxt}</td><td class="n">${pMoney(p.total)}</td><td>${pStatus(p.status)}</td></tr>`;
  }).join('');

  const chips = Object.keys(counts).map(s => `${pStatus(s)} × ${counts[s]}`).join(' &nbsp; ');

  return `<section>
  <div class="head">
    <div>
      <div class="brand-name" dir="ltr">SAMA CROCHET</div>
      <div class="brand-sub">${pLbl('ملخص الطلبات', 'Orders summary')}</div>
    </div>
    <div class="idbox"><div class="t">${pLbl('عدد الطلبات', 'Orders')}</div><div class="v">${ps.length}</div>
      <div class="t" style="margin-top:2px;">${new Date().toLocaleString('en-GB')}</div></div>
  </div>
  <table>
    <thead><tr>
      <th class="n">#</th><th>${pLbl('رقم الطلب', 'Order ID')}</th><th>${pLbl('التاريخ', 'Date')}</th>
      <th>${pLbl('المدينة', 'City')}</th><th>${pLbl('المنتجات', 'Items')}</th>
      <th class="n">${pLbl('المجموع', 'Total')}</th><th>${pLbl('الحالة', 'Status')}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="chips">${chips}</div>
  <table class="totals">
    <tr><td>${pLbl('مجموع الطلبات (بدون الملغاة)', 'Sum (excl. cancelled)')}</td><td class="n">${pMoney(sum)}</td></tr>
    <tr class="grand"><td>${pLbl('عدد الطلبات الفعالة', 'Active orders')}</td><td class="n">${active.length}</td></tr>
  </table>
  <div class="foot">${pLbl('هاد المستند ما فيه أسماء ولا هواتف ولا عناوين.', 'This document contains no names, phone numbers or addresses.')}</div>
</section>`;
}

function buildPrintDoc(title, bodyHtml) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap"><style>${PRINT_CSS}</style></head><body><div class="bar"><span>معاينة الطباعة · Print preview — اختار "حفظ كـ PDF" / "Save as PDF"</span><button onclick="window.print()">طباعة / PDF · Print</button></div><div class="page">${bodyHtml}</div><script>window.addEventListener('load',function(){var done=false;var go=function(){if(done)return;done=true;setTimeout(function(){window.print();},350);};if(document.fonts&&document.fonts.ready){document.fonts.ready.then(go);setTimeout(go,2500);}else{go();}});<\/script></body></html>`;
}

function openPrintDoc(html) {
  let w = null;
  try { w = window.open('', '_blank'); } catch (e) { w = null; }
  if (w && w.document) {
    w.document.open(); w.document.write(html); w.document.close();
    return true;
  }
  // النافذة المنبثقة محجوبة: كنستعملو iframe مخبي
  try {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    setTimeout(() => { try { fr.remove(); } catch (e) {} }, 120000);
    return true;
  } catch (e) {
    toast('ما قدرناش نفتحو نافذة الطباعة. سمحي بالنوافذ المنبثقة (pop-ups) وعاودي ❌', 'danger');
    return false;
  }
}

// طباعة طلب واحد (بطاقة توصيل)
function printOrder(row) {
  const o = adminOrdersCache.find(x => x._row === row);
  if (!o) { toast('ما لقيناش هاد الطلب. حدثي القائمة ❌', 'danger'); return; }
  const p = orderForPrint(o);
  openPrintDoc(buildPrintDoc('SAMA-CROCHET-' + (p.orderId || ('order-row-' + p.row)), slipHtml(p)));
}

function exportOrdersList(list) {
  const mode = document.getElementById('ordDocType').value;
  const ps = list.map(orderForPrint);
  const stamp = new Date().toISOString().slice(0, 10);
  if (mode === 'summary') {
    openPrintDoc(buildPrintDoc('SAMA-CROCHET-orders-summary-' + stamp, summaryHtml(ps)));
  } else {
    openPrintDoc(buildPrintDoc('SAMA-CROCHET-order-slips-' + stamp, ps.map(slipHtml).join('')));
  }
}

function exportSelectedOrders() {
  const list = adminOrdersCache.filter(o => selectedOrderRows.has(o._row));
  if (!list.length) { toast('حددي طلب واحد على الأقل ♡', 'danger'); return; }
  exportOrdersList(list);
}

function exportAllOrders() {
  if (!adminOrdersCache.length) { toast('ما كاين حتى طلب ♡', 'danger'); return; }
  const mode = document.getElementById('ordDocType').value;
  if (mode === 'slip' && adminOrdersCache.length > 1 &&
      !confirm('غادي تطبع بطاقات فيها أسماء وهواتف وعناوين ديال ' + adminOrdersCache.length + ' زبون. بغيتي تكمل؟\n(باش تحافظ على الخصوصية، اختار "ملخص" إلا ما كتحتاجش المعلومات الشخصية)')) {
    return;
  }
  exportOrdersList(adminOrdersCache);
}

// ══════════════════════════════
//  تقييمات الزبناء الحقيقية (Feature 08)
//  - الشراء كيتوثق فالسيرفر (Order ID + تم التسليم + المنتج فالطلب + بلا تكرار)
//  - التقييم كيدخل "قيد المراجعة" وما كيبانش حتى توافق عليه من الأدمين
// ══════════════════════════════
let reviewsData = [];            // التقييمات الموافق عليها (عامة)
let reviewsLoaded = false;
let reviewsLoadPromise = null;
let reviewRating = 0;
let reviewInFlight = false;
let reviewClientRef = null;
let adminReviews = [];

async function loadReviews(force) {
  if (reviewsLoaded && !force) return reviewsData;
  if (reviewsLoadPromise) return reviewsLoadPromise;
  reviewsLoadPromise = (async function () {
    try {
      const res = await publicApi('getReviews', {}, 15000);
      if (res && res.status === 'ok' && Array.isArray(res.reviews)) {
        reviewsData = res.reviews.map(r => ({
          productId: String(r.productId),
          productName: String(r.productName || ''),
          rating: Number(r.rating) || 0,
          name: String(r.name || ''),
          text: String(r.text || ''),
          date: String(r.date || '')
        })).filter(r => r.rating >= 1 && r.rating <= 5 && r.text);
        reviewsLoaded = true;
      }
    } finally {
      reviewsLoadPromise = null;
    }
    return reviewsData;
  })();
  return reviewsLoadPromise;
}

function starsHtml(n) {
  const r = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return `<span class="rv-stars" role="img" aria-label="${r} من 5"><span class="rv-on">${'★'.repeat(r)}</span><span class="rv-off">${'★'.repeat(5 - r)}</span></span>`;
}

function renderProductReviews(productId) {
  const summary = document.getElementById('rvSummary');
  const listEl = document.getElementById('rvList');
  if (!summary || !listEl) return;
  const pid = String(productId);
  const list = reviewsData.filter(r => r.productId === pid);
  const count = list.length;
  if (count) {
    const avg = list.reduce((s, r) => s + r.rating, 0) / count;
    summary.innerHTML = `<span class="rv-avg">${avg.toFixed(1)}</span> ${starsHtml(avg)} <span class="rv-count">(${count} تقييم)</span>`;
    listEl.innerHTML = list.map(r => `
      <article class="rv-item">
        <div>${starsHtml(r.rating)}</div>
        <p class="review-text">${escapeHtml(r.text)}</p>
        <div class="review-author">— ${escapeHtml(r.name || 'زبون موثق')}</div>
        <div class="rv-meta"><span class="rv-verified">✔ شراء موثق</span> ${r.date ? '· ' + escapeHtml(r.date) : ''}</div>
      </article>`).join('');
  } else {
    summary.innerHTML = '<span class="rv-count">ما كاين حتى تقييم بعد</span>';
    listEl.innerHTML = '<p class="rv-empty">كوني أول وحدة تقيمي هاد المنتج بعد ما يوصلك الطلب ♡</p>';
  }
}

function prepareProductReviews(productId) {
  const wrap = document.getElementById('rvFormWrap');
  if (wrap) wrap.style.display = 'none';
  ['rvOrderId', 'rvName', 'rvText'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  setReviewRating(0);
  setReviewMsg('', '');
  renderProductReviews(productId);
  loadReviews().then(() => { if (currentProductId === productId) renderProductReviews(productId); });
}

function setReviewMsg(text, type) {
  const el = document.getElementById('rvFormMsg');
  if (!el) return;
  el.textContent = text;
  el.className = 'rv-form-msg' + (type ? ' ' + type : '');
}

function setReviewRating(v) {
  reviewRating = v;
  document.querySelectorAll('#rvStarInput .rv-star-btn').forEach(b => {
    const n = Number(b.dataset.v);
    b.classList.toggle('on', n <= v);
    b.setAttribute('aria-checked', n === v ? 'true' : 'false');
  });
}

function toggleReviewForm() {
  const wrap = document.getElementById('rvFormWrap');
  if (!wrap) return;
  const open = wrap.style.display === 'none' || !wrap.style.display;
  wrap.style.display = open ? 'block' : 'none';
  if (open) {
    // اقتراح أرقام طلباتك الأخيرة فهاد الجهاز (غير الأرقام، بلا معلومات شخصية)
    const dl = document.getElementById('rvRecentOrders');
    if (dl) {
      dl.innerHTML = (orders || [])
        .filter(o => o && /^SC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(o.orderId || '')))
        .slice(0, 5).map(o => `<option value="${escapeHtml(o.orderId)}"></option>`).join('');
    }
    const inp = document.getElementById('rvOrderId');
    if (inp) setTimeout(() => inp.focus(), 100);
  }
}

async function submitReview() {
  if (reviewInFlight) return;
  const core = normalizeOrderIdClient(document.getElementById('rvOrderId').value);
  const name = document.getElementById('rvName').value.trim();
  const text = document.getElementById('rvText').value.trim();
  const p = products.find(x => x.id === currentProductId);
  if (!p) return;
  if (!core) { setReviewMsg('دخلي رقم الطلب بشكل صحيح (بحال SC-7K3Q-X9M2).', 'err'); return; }
  if (!reviewRating) { setReviewMsg('اختاري عدد النجوم.', 'err'); return; }
  if (text.length < 5) { setReviewMsg('كتبي رأيك (5 حروف على الأقل).', 'err'); return; }

  const btn = document.getElementById('rvSubmitBtn');
  const btnHtml = btn ? btn.innerHTML : '';
  reviewInFlight = true;
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الإرسال...'; }
  setReviewMsg('', '');

  if (!reviewClientRef) reviewClientRef = newClientRef();
  const res = await publicApi('addReview', {
    productId: p.id,
    orderId: 'SC-' + core.slice(0, 4) + '-' + core.slice(4),
    rating: reviewRating, name, text, clientRef: reviewClientRef
  }, 30000);

  reviewInFlight = false;
  if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }

  if (res && res.status === 'ok') {
    reviewClientRef = null;
    ['rvOrderId', 'rvName', 'rvText'].forEach(id => { document.getElementById(id).value = ''; });
    setReviewRating(0);
    setReviewMsg('شكرا ♡ تقييمك توصلنا وغادي نراجعوه قبل ما يبان فالموقع.', 'ok');
    return;
  }
  const code = res && res.message;
  const msgs = {
    invalid_input: 'تأكدي من النجوم والرأي وعاودي.',
    order_not_found: 'ما لقيناش طلب بهاد الرقم. تأكدي من الرقم.',
    order_not_delivered: 'تقدري تقيمي غير بعد ما يوصلك الطلب (حالتو خاصها تكون "تم التسليم").',
    product_not_in_order: 'هاد المنتج ماشي فهاد الطلب.',
    already_reviewed: 'سبق ليك قيمتي هاد المنتج بهاد الطلب. شكرا ♡',
    too_many_attempts: 'كثرو المحاولات، عاودي بعد شوية.',
    busy: 'السيرفر مشغول، عاودي بعد ثواني.'
  };
  if (code && code !== 'server_error') reviewClientRef = null;   // جواب نهائي: مرجع جديد للمحاولة الجاية
  setReviewMsg(msgs[code] || 'مشكل فالاتصال، حاولي مرة أخرى.', 'err');
}

// قسم الآراء فالصفحة الرئيسية: كيبان غير ملي يكون تقييم حقيقي موافق عليه
function renderHomeReviews() {
  const wrap = document.getElementById('homeReviews');
  const grid = document.getElementById('homeReviewsGrid');
  if (!wrap || !grid) return;
  const list = reviewsData.slice(0, 6);
  if (!list.length) { wrap.style.display = 'none'; grid.innerHTML = ''; return; }
  grid.innerHTML = list.map(r => `
    <div class="review-card">
      <div class="review-stars">${starsHtml(r.rating)}</div>
      <p class="review-text">${escapeHtml(r.text)}</p>
      <div class="review-author">— ${escapeHtml(r.name || 'زبون موثق')}</div>
      <div class="rv-meta">${escapeHtml(r.productName)} · <span class="rv-verified">✔ شراء موثق</span></div>
    </div>`).join('');
  wrap.style.display = 'block';
}

// ── الأدمين ──
const REVIEW_STATUS_LABELS = { pending: 'قيد المراجعة', approved: 'موافق عليه', rejected: 'مرفوض' };

async function loadReviewsAdmin() {
  const empty = document.getElementById('reviewsAdminEmpty');
  if (empty) { empty.style.display = 'block'; empty.textContent = 'جاري تحميل التقييمات...'; }
  const res = await apiCall('getReviewsAdmin');
  if (!res || res.status !== 'ok' || !Array.isArray(res.reviews)) {
    if (empty) empty.textContent = 'تعذر تحميل التقييمات. حاولي مرة أخرى.';
    return;
  }
  adminReviews = res.reviews;
  renderReviewsAdmin();
}

function renderReviewsAdmin() {
  const list = document.getElementById('reviewsAdminList');
  const empty = document.getElementById('reviewsAdminEmpty');
  if (!list || !empty) return;
  const filter = document.getElementById('rvAdminFilter').value;
  const pending = adminReviews.filter(r => r.status === 'pending').length;
  const badge = document.getElementById('rvPendingBadge');
  if (badge) badge.textContent = pending ? ' (' + pending + ')' : '';
  const shown = adminReviews.filter(r => filter === 'all' || r.status === filter);
  if (!shown.length) {
    list.innerHTML = '';
    empty.style.display = 'block';
    empty.textContent = adminReviews.length ? 'ما كاين حتى تقييم فهاد الفئة.' : 'ما توصلتي بحتى تقييم بعد.';
    return;
  }
  empty.style.display = 'none';
  list.innerHTML = shown.map(r => {
    const validId = /^RV-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(r.reviewId));
    const pill = r.status === 'approved' ? 'done' : (r.status === 'rejected' ? 'cancelled' : '');
    const actions = validId ? `
        ${r.status !== 'approved' ? `<button class="status-save-btn" style="background:#16a34a;" onclick="setReviewStatusAdmin('${r.reviewId}','approved')"><i class="fas fa-check"></i> موافقة</button>` : ''}
        ${r.status !== 'rejected' ? `<button class="status-save-btn" style="background:#d97706;" onclick="setReviewStatusAdmin('${r.reviewId}','rejected')"><i class="fas fa-ban"></i> رفض</button>` : ''}
        <button class="status-save-btn" style="background:#dc2626;" onclick="deleteReviewAdmin('${r.reviewId}')"><i class="fas fa-trash"></i> حذف</button>`
      : '<span class="rv-meta">معرّف غير صالح</span>';
    return `
    <div class="order-card rv-admin-card">
      <div class="rv-admin-top">
        <strong>${escapeHtml(r.productName || ('#' + r.productId))}</strong>
        <span class="track-status-pill ${pill}">${REVIEW_STATUS_LABELS[r.status] || escapeHtml(r.status)}</span>
      </div>
      <div>${starsHtml(r.rating)}</div>
      <p class="rv-admin-text">${escapeHtml(r.text)}</p>
      <div class="rv-admin-meta">
        <span>👤 ${r.name ? escapeHtml(r.name) : '— (بلا اسم)'}</span>
        <span>📅 ${escapeHtml(r.date)}</span>
        <span dir="ltr">🔖 ${escapeHtml(r.orderId)}</span>
        ${r.verified ? '<span class="rv-verified">✔ شراء موثق</span>' : ''}
      </div>
      <div class="rv-admin-actions">${actions}</div>
    </div>`;
  }).join('');
}

async function setReviewStatusAdmin(reviewId, status) {
  const res = await apiCall('setReviewStatus', { reviewId, status });
  if (!res || res.status !== 'ok') { toast('تعذر تحديث التقييم ❌', 'danger'); return; }
  const r = adminReviews.find(x => x.reviewId === reviewId);
  if (r) r.status = status;
  reviewsLoaded = false;          // العموم: نعاودو نحملو فالمرة الجاية
  renderReviewsAdmin();
  toast(status === 'approved' ? 'تمت الموافقة على التقييم ✓' : 'تم رفض التقييم ✓', 'success');
}

async function deleteReviewAdmin(reviewId) {
  if (!confirm('بغيتي تمسح هاد التقييم نهائيا؟')) return;
  const res = await apiCall('deleteReview', { reviewId });
  if (!res || res.status !== 'ok') { toast('تعذر مسح التقييم ❌', 'danger'); return; }
  adminReviews = adminReviews.filter(x => x.reviewId !== reviewId);
  reviewsLoaded = false;
  renderReviewsAdmin();
  toast('تم مسح التقييم ✓', 'success');
}

async function apiCall(action, payload = {}) {
  const protectedActions = ['addProduct', 'updateProduct', 'deleteProduct', 'updateOrderStatus', 'getOrders', 'saveDeliveryRates', 'getReviewsAdmin', 'setReviewStatus', 'deleteReview'];
  const body = protectedActions.includes(action)
    ? { action, password: adminPassword, ...payload }
    : { action, ...payload };
  try {
    const res = await fetch(SHEET_API, { method: 'POST', body: JSON.stringify(body) });
    const data = await res.json();
    if (data.status === 'error' && data.message === 'Unauthorized') {
      toast('غير مسموح، دخلي من جديد ❌', 'danger');
      adminLogout();
    }
    return data;
  } catch (e) {
    console.log('API error', e);
    return { status: 'error', message: 'network' };
  }
}

// ══════════════════════════════
//  منتجاتك الأصلية (72 منتج) — نسخة احتياطية محلية
// ══════════════════════════════
let products = JSON.parse(localStorage.getItem('sama_products')) || [
  {id:1,cat:'keychains',name:'Chicken with Flowers',desc:'كتكوت لطيف مع ورود كروشيه ♡',price:46,oldPrice:0,stock:10,img:'images/1.jpg'},
  {id:2,cat:'keychains',name:'Strawberry Keychain',desc:'سلسلة مفاتيح فراولة لطيفة ♡',price:48,oldPrice:60,stock:8,img:'images/2.jpg'},
  {id:3,cat:'keychains',name:'Romantic Fllouss',desc:'كتكوت ضريف يحمل قلب أحمر',price:62,oldPrice:0,stock:5,img:'images/3.jpg'},
  {id:4,cat:'keychains',name:'Tomato Keychain',desc:'سلسلة مفاتيح طماطم مضحكة ♡',price:56,oldPrice:0,stock:12,img:'images/4.jpg'},
  {id:5,cat:'keychains',name:'Nishinoya Volleyball',desc:'نيشينويا مع الكرة الطائرة - Haikyuu ♡',price:57,oldPrice:0,stock:3,img:'images/5.jpg'},
  {id:6,cat:'keychains',name:'Hinata Volleyball',desc:'هيناتا مع الكرة الطائرة - Haikyuu ♡',price:57,oldPrice:0,stock:4,img:'images/6.jpg'},
  {id:7,cat:'keychains',name:'Kaito Kid Keychain',desc:'كايتو كيد - شخصية لطيفة ♡',price:44,oldPrice:0,stock:7,img:'images/7.jpg'},
  {id:8,cat:'accessories',name:'Mikasa Scarf & Gloves',desc:'طقم وشاح وقفازات ميكاسا',price:289,oldPrice:350,stock:2,img:'images/8.jpg'},
  {id:9,cat:'accessories',name:'Crochet Gloves',desc:'قفازات كروشيه دافئة ♡',price:78,oldPrice:0,stock:6,img:'images/9.jpg'},
  {id:10,cat:'flowers',name:'White Tulip Bouquet',desc:'باقة توليب أبيض أنيقة ملفوفة بشريط ♡',price:25,oldPrice:0,stock:15,img:'images/10.jpg'},
  {id:11,cat:'keychains',name:'Graduation Girl Keychain',desc:'فتاة تخرج بقبعة وثوب التخرج، سلسلة مفاتيح ♡',price:63,oldPrice:0,stock:4,img:'images/11.jpg'},
  {id:12,cat:'keychains',name:'Mini Scarf Keychain',desc:'سلسلة مفاتيح وشاح صغير ♡',price:28,oldPrice:0,stock:20,img:'images/12.jpg'},
  {id:13,cat:'dolls',name:'Sunflower Girl Doll',desc:'فتاة مع دوار الشمس ♡',price:70,oldPrice:0,stock:3,img:'images/13.jpg'},
  {id:14,cat:'flowers',name:'Single Carnation',desc:'زهرة قرنفل واحدة أنيقة ♡',price:60,oldPrice:0,stock:9,img:'images/14.jpg'},
  {id:15,cat:'flowers',name:'Bouquet of Carnations',desc:'باقة ورود قرنفل متعددة الألوان ♡',price:230,oldPrice:280,stock:2,img:'images/15.jpg'},
  {id:16,cat:'flowers',name:'Sunflower',desc:'دوار شمس كبير مشرق ♡',price:70,oldPrice:0,stock:5,img:''},
  {id:17,cat:'accessories',name:'Mirror Flower Crochet',desc:'مرآة الزهور كروشيه ♡',price:119,oldPrice:0,stock:3,img:'images/38.jpg'},
  {id:18,cat:'keychains',name:'Mushroom Keychain',desc:'سلسلة مفاتيح فطر لطيف ♡',price:44,oldPrice:0,stock:11,img:''},
  {id:19,cat:'keychains',name:'Octopus Keychain',desc:'سلسلة مفاتيح أخطبوط لطيف ♡',price:50,oldPrice:0,stock:8,img:''},
  {id:20,cat:'flowers',name:'Bouquet of Lily Flowers',desc:'باقة زنابق حمراء فاخرة ملفوفة بورق كرافت ♡',price:146,oldPrice:180,stock:2,img:'images/20.jpg'},
  {id:21,cat:'flowers',name:'Rose Flower',desc:'وردة كروشيه رومانسية ♡',price:62,oldPrice:0,stock:7,img:'images/21.jpg'},
  {id:22,cat:'dolls',name:'Large Handmade Doll',desc:'دمية كروشيه كبيرة وجميلة ♡',price:370,oldPrice:420,stock:1,img:'images/22.jpg'},
  {id:23,cat:'dolls',name:'Folk Character Doll',desc:'دمية شخصية تراثية بلباس تقليدي ملون ♡',price:325,oldPrice:0,stock:2,img:'images/23.jpg'},
  {id:24,cat:'dolls',name:'Mini Pig Doll',desc:'خنزير صغير كروشيه لطيف ♡',price:85,oldPrice:0,stock:5,img:'images/24.jpg'},
  {id:25,cat:'keychains',name:'Teddy Bear Keychain',desc:'دبدوب صغير سلسلة مفاتيح ♡',price:45,oldPrice:0,stock:14,img:'images/25.jpg'},
  {id:26,cat:'keychains',name:'Romantic Fllouss 2',desc:'سلسلة مفاتيح كتكوت يحمل وردة ♡',price:65,oldPrice:0,stock:6,img:''},
  {id:27,cat:'keychains',name:'Little Fllouss',desc:'سلسلة مفاتيح ورود صغيرة لطيفة ♡',price:40,oldPrice:0,stock:10,img:''},
  {id:28,cat:'dolls',name:'Batman Doll',desc:'دمية باتمان كروشيه مميزة',price:129,oldPrice:0,stock:3,img:'images/28.jpg'},
  {id:29,cat:'keychains',name:'Mini Flowers',desc:'سلسلة مفاتيح ورود صغيرة جداً ♡',price:25,oldPrice:0,stock:18,img:'images/29.jpg'},
  {id:30,cat:'keychains',name:'Chicken Bo3o',desc:'دجاجة بوعو لطيفة سلسلة مفاتيح ♡',price:59,oldPrice:0,stock:7,img:'images/30.jpg'},
  {id:31,cat:'flowers',name:'Flowers Box',desc:'صندوق ورود كروشيه جميل ♡',price:79,oldPrice:0,stock:4,img:'images/31.jpg'},
  {id:32,cat:'keychains',name:'Little Bear',desc:'دب صغير سلسلة مفاتيح لطيف ♡',price:45,oldPrice:0,stock:9,img:'images/32.jpg'},
  {id:33,cat:'accessories',name:'Book Marker',desc:'علامة كتاب كروشيه مميزة ♡',price:25,oldPrice:0,stock:20,img:'images/33.jpg'},
  {id:34,cat:'accessories',name:'Gold Earrings',desc:'أقراط ذهبية كروشيه ♡',price:43,oldPrice:0,stock:6,img:''},
  {id:35,cat:'accessories',name:'Flower Earrings',desc:'أقراط الورود كروشيه ♡',price:45,oldPrice:0,stock:8,img:''},
  {id:36,cat:'keychains',name:'Naruto Keychain',desc:'ناروتو من انمي ناروتو ♡',price:40,oldPrice:0,stock:10,img:'images/36.jpg'},
  {id:37,cat:'keychains',name:'Gojo Satoru Keychain',desc:'جوجو من انمي جوجتسو كايسن ♡',price:45,oldPrice:0,stock:7,img:'images/37.jpg'},
  {id:38,cat:'accessories',name:'Strawberry Earrings',desc:'أقراط فراولة كروشيه ♡',price:43,oldPrice:0,stock:5,img:'images/17.jpg'},
  {id:39,cat:'keychains',name:'Panda',desc:'باندا كروشيه لطيف ♡',price:40,oldPrice:0,stock:11,img:'images/39.jpg'},
  {id:40,cat:'keychains',name:'Spider-Man',desc:'سلسلة مفاتيح للرجل العنكبوت ♡',price:50,oldPrice:0,stock:8,img:'images/45.jpg'},
  {id:41,cat:'flowers',name:'Bouquet Flowers',desc:'ورود كروشيه جميلة ♡',price:279,oldPrice:320,stock:2,img:''},
  {id:42,cat:'keychains',name:'Kout-kout Twin',desc:'توأم كتاكيت لطيف بقبعة وردية ♡',price:42,oldPrice:0,stock:6,img:''},
  {id:43,cat:'accessories',name:'Rose Flower Earrings',desc:'أقراط ورود حمراء كروشيه ♡',price:45,oldPrice:0,stock:5,img:''},
  {id:44,cat:'keychains',name:'Daisy Chick Bag Charm',desc:'كتكوت أصفر ظريف بزهرة بيضاء، تعليقة شنطة أنيقة ♡',price:58,oldPrice:0,stock:8,img:''},
  {id:45,cat:'keychains',name:'Strawberry Bouquet Charm',desc:'قنينة فراولة صغيرة بزهرة بيضاء، تعليقة شنطة أو مفاتيح ♡',price:65,oldPrice:0,stock:7,img:''},
  {id:46,cat:'keychains',name:'Chick with Heart Keychain',desc:'كتكوت أصفر ظريف حامل قلب أحمر كروشيه ♡',price:48,oldPrice:0,stock:12,img:'images/46.jpg'},
  {id:47,cat:'keychains',name:'Cherry Tomato Keychain',desc:'طماطم حمراء ظريفة بوجه مبتسم، سلسلة مفاتيح ♡',price:42,oldPrice:0,stock:14,img:'images/47.jpg'},
  {id:48,cat:'keychains',name:'Volleyball Player Keychain',desc:'لاعب كرة طائرة مع الكرة، تعليقة مزدوجة ظريفة ♡',price:62,oldPrice:0,stock:6,img:'images/48.jpg'},
  {id:49,cat:'keychains',name:'Curly Hair Player Keychain',desc:'شخصية بشعر مجعد أحمر مع كرة طائرة، تعليقة مزدوجة ♡',price:62,oldPrice:0,stock:6,img:'images/49.jpg'},
  {id:50,cat:'keychains',name:'Gentleman Keychain',desc:'شخصية أنيقة بقبعة ونظارة وربطة عنق حمراء ♡',price:55,oldPrice:0,stock:8,img:'images/50.jpg'},
  {id:51,cat:'accessories',name:'Rose Scarf & Gloves Set',desc:'طقم وشاح وقفازات بدون أصابع، مطرز بورود حمراء، دافئ وأنيق ♡',price:195,oldPrice:230,stock:3,img:'images/51.jpg'},
  {id:52,cat:'accessories',name:'Olive Wrist Warmers',desc:'قفازات كروشيه بدون أصابع، لون زيتوني هادئ ♡',price:85,oldPrice:0,stock:7,img:'images/52.jpg'},
  {id:53,cat:'flowers',name:'Single Purple Tulip Bouquet',desc:'توليب بنفسجي واحد ملفوف بورق أنيق، هدية بسيطة ♡',price:38,oldPrice:0,stock:10,img:'images/53.jpg'},
  {id:54,cat:'keychains',name:'Beret Girl Keychain',desc:'فتاة أنيقة ببيريه أسود وشعر مجعد، سلسلة مفاتيح ♡',price:55,oldPrice:0,stock:6,img:'images/54.jpg'},
  {id:55,cat:'keychains',name:'Mini Scarf Bag Charm',desc:'وشاح صغير عنابي، تعليقة شنطة لطيفة ♡',price:35,oldPrice:0,stock:12,img:'images/55.jpg'},
  {id:56,cat:'dolls',name:'Sunflower Crown Doll',desc:'دمية بفستان أصفر وتاج ورود، تفاصيل دقيقة جداً ♡',price:105,oldPrice:0,stock:3,img:'images/56.jpg'},
  {id:57,cat:'flowers',name:'Fluffy Pink Peony',desc:'زهرة بيوني وردية منفوشة بساق وأوراق خضراء ♡',price:68,oldPrice:0,stock:6,img:'images/57.jpg'},
  {id:58,cat:'flowers',name:'Roses Bouquet in Vase',desc:'باقة ورود متعددة الألوان (أحمر، وردي، عنابي)، هدية فاخرة ♡',price:265,oldPrice:310,stock:3,img:'images/58.jpg'},
  {id:59,cat:'flowers',name:'Sunflower & Daisy Bouquet',desc:'باقة دوار الشمس مع أقحوان أبيض، مغلفة بشكل أنيق ♡',price:195,oldPrice:0,stock:3,img:'images/16.jpg'},
  {id:60,cat:'accessories',name:'Strawberry Blossom Earrings',desc:'أقراط فراولة معلقة بزهرة بيضاء، خفيفة وأنيقة ♡',price:48,oldPrice:0,stock:9,img:'images/60.jpg'},
  {id:61,cat:'keychains',name:'Ghost Friends Keychain',desc:'شبح ظريف بقبعة ملونة، سلسلة مفاتيح ♡',price:45,oldPrice:0,stock:10,img:'images/61.jpg'},
  {id:62,cat:'keychains',name:'Curly Jellyfish Keychain',desc:'قنديل بحر بأذرع متعرجة، تفاصيل دقيقة، تعليقة مميزة ♡',price:68,oldPrice:0,stock:6,img:'images/19.jpg'},
  {id:63,cat:'flowers',name:'Blue Lily Bouquet',desc:'باقة زنابق زرقاء وكحلية فاخرة مع بطاقة تهنئة ♡',price:275,oldPrice:320,stock:2,img:'images/63.jpg'},
  {id:64,cat:'keychains',name:'Bear Couple Keychain',desc:'دبدوبين متحابين يدا بيد مع قلب، طقم سلسلتين مفاتيح ♡',price:75,oldPrice:0,stock:5,img:'images/18.jpg'},
  {id:65,cat:'accessories',name:'Granny Square Flower Bag',desc:'شنطة كروشيه مربعات مزينة بورود بيضاء، متوفرة بالوردي والبنفسجي ♡',price:220,oldPrice:0,stock:2,img:'images/26.jpg'},
  {id:66,cat:'keychains',name:'Froggy Chick Keychain',desc:'كتكوت أصفر بقبعة ضفدع خضراء لطيفة ♡',price:48,oldPrice:0,stock:8,img:'images/27.jpg'},
  {id:67,cat:'accessories',name:'Frog Bookmark',desc:'علامة كتاب ضفدع بعيون كبيرة ولسان أحمر ظريف ♡',price:35,oldPrice:0,stock:10,img:'images/34.jpg'},
  {id:68,cat:'accessories',name:'Mouse Bookmark',desc:'علامة كتاب فأر بذيل طويل وأذنين ورديتين ♡',price:35,oldPrice:0,stock:10,img:'images/35.jpg'},
  {id:69,cat:'keychains',name:'Chick Friends Keychain Set',desc:'مجموعة كتاكيت بقبعات متنوعة (ضفدع، أرنب، فراولة، عادي) ♡',price:120,oldPrice:0,stock:4,img:'images/41.jpg'},
  {id:70,cat:'flowers',name:'Mixed Flowers in Vase',desc:'باقة ورود متنوعة (زنبق أبيض، ورد أحمر ووردي) داخل مزهرية زجاجية أنيقة ♡',price:320,oldPrice:0,stock:2,img:'images/42.jpg'},
  {id:71,cat:'keychains',name:'Bear & Panda Face Keychain',desc:'سلسلة مفاتيح وجه دب/باندا/قطة، متوفرة بعدة ألوان ♡',price:40,oldPrice:0,stock:12,img:'images/43.jpg'},
  {id:72,cat:'accessories',name:'Beaded Hair Cap',desc:'طاقية شعر كروشيه وردية بخرزات معلقة، إكسسوار أنيق للشعر ♡',price:85,oldPrice:0,stock:4,img:'images/44.jpg'}
];

let cart = JSON.parse(localStorage.getItem('sama_cart')) || [];
let orders = JSON.parse(localStorage.getItem('sama_orders')) || [];
let currentFilter = 'all';
let currentProductId = null;

const CAT_LABELS = {keychains:'سلاسل مفاتيح',dolls:'دمى',flowers:'ورود',accessories:'إكسسوارات'};
const CAT_ICONS  = {keychains:'🔑',dolls:'🪆',flowers:'🌸',accessories:'✨'};

function saveProducts(){localStorage.setItem('sama_products',JSON.stringify(products));}
function saveCart(){localStorage.setItem('sama_cart',JSON.stringify(cart));}
function saveOrders(){localStorage.setItem('sama_orders',JSON.stringify(orders));}

// ══════════════════════════════
//  PAGES
// ══════════════════════════════
function showPage(id){
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('page-'+id).classList.add('active');
  setActivebnav(id);
  window.scrollTo({top:0,behavior:'smooth'});
  if(id==='products') renderProducts();
  if(id==='home'){ renderFeatured(); renderHomeReviews(); }
}

function goToPage(id){
  closeSideMenu();
  showPage(id);
}

function goToProducts(cat){
  closeSideMenu();
  showPage('products');
  currentFilter = cat;
  document.querySelectorAll('.filter-btn').forEach(b=>{
    b.classList.toggle('active', b.dataset.cat===cat);
  });
  renderProducts();
}

function goToCustomOrder(){
  closeSideMenu();
  showPage('contact');
  const msgEl = document.getElementById('ctMsg');
  if(msgEl && !msgEl.value) msgEl.value = 'مرحبا، عندي فكرة لطلب مخصص (لون/حجم/تصميم خاص)، بغيت نتواصل معاكم بخصوصها.';
}

function openMyAccount(){
  closeSideMenu();
  toast('ميزة "حسابي" غادي تكون متوفرة قريبا ✨','');
}

function openSideMenu(){
  document.getElementById('sideMenu').classList.add('open');
  document.getElementById('sideMenuOverlay').classList.add('show');
  document.getElementById('hamburgerBtn').classList.add('active');
  document.body.style.overflow='hidden';
}
function closeSideMenu(){
  document.getElementById('sideMenu').classList.remove('open');
  document.getElementById('sideMenuOverlay').classList.remove('show');
  document.getElementById('hamburgerBtn').classList.remove('active');
  document.body.style.overflow='';
}

function openSearchBar(){
  document.getElementById('quickSearchBar').classList.add('open');
  setTimeout(()=>document.getElementById('quickSearchInput').focus(),150);
}
function closeSearchBar(){
  document.getElementById('quickSearchBar').classList.remove('open');
}

const INFO_CONTENT = {
  terms: {
    title: 'شروط الاستخدام',
    body: `<p>باستخدامك لموقع SAMA CROCHET فأنت توافقين على الشروط التالية:</p>
    <p>• جميع المنتجات مصنوعة يدويا 100%، قد تختلف تفاصيل بسيطة بين القطعة والصورة المعروضة.</p>
    <p>• الأسعار المعروضة بالدرهم المغربي وقابلة للتغيير دون إشعار مسبق.</p>
    <p>• يُمنع نسخ أو إعادة استخدام محتوى الموقع (صور، نصوص) دون إذن مسبق.</p>`
  },
  saleTerms: {
    title: 'شروط البيع',
    body: `<p>• الدفع يتم عند استلام الطلب (Cash on Delivery) في جميع المدن المغربية.</p>
    <p>• بعض المنتجات تُصنع حسب الطلب وقد تحتاج 2-3 أيام قبل الشحن.</p>
    <p>• رسوم التوصيل تُحدد حسب المدينة ويُخبر بها الزبون عند تأكيد الطلب عبر واتساب.</p>
    <p>• الطلبات المخصصة (لون/حجم خاص) غير قابلة للإرجاع أو الاستبدال.</p>`
  },
  privacy: {
    title: 'سياسة الخصوصية',
    body: `<p>نحترم خصوصيتك. المعلومات التي نجمعها (الاسم، الهاتف، العنوان) تُستخدم فقط لمعالجة طلبك والتواصل معك بخصوصه.</p>
    <p>لا نشارك بياناتك مع أي طرف ثالث لأغراض تسويقية.</p>
    <p>لأي استفسار حول بياناتك، تواصلي معنا مباشرة عبر واتساب.</p>`
  },
  faq: {
    title: 'الأسئلة الشائعة',
    body: `<p><strong>كم تستغرق مدة التوصيل؟</strong><br>عادة من 2 إلى 5 أيام عمل حسب المدينة.</p>
    <p><strong>هل يمكن تخصيص لون المنتج؟</strong><br>نعم، تواصلي معنا عبر واتساب أو "الطلبات الخاصة" فالقائمة.</p>
    <p><strong>ما هي طريقة الدفع؟</strong><br>الدفع نقدا عند استلام الطلب فقط.</p>
    <p><strong>هل يمكن إرجاع المنتج؟</strong><br>نعم خلال 7 أيام، ما عدا الطلبات المخصصة.</p>`
  },
  returns: {
    title: 'سياسة الإرجاع والاستبدال',
    body: `<p>• يمكن إرجاع أو استبدال المنتج خلال 7 أيام من الاستلام بشرط أن يكون بحالته الأصلية.</p>
    <p>• المنتجات المخصصة (حسب الطلب) غير قابلة للإرجاع أو الاستبدال.</p>
    <p>• للبدء بعملية إرجاع، تواصلي معنا عبر واتساب مع رقم الطلب.</p>`
  }
};

function openInfoModal(key){
  const info = INFO_CONTENT[key];
  if(!info) return;
  document.getElementById('infoModalBody').innerHTML = `<h3>${info.title}</h3>${info.body}`;
  document.getElementById('infoModal').classList.add('show');
}

// ══════════════════════════════
//  تتبع الطلب
// ══════════════════════════════
function cleanPhoneNumber(phone){
  let p = String(phone||'').replace(/[^0-9]/g,'');
  if(p.startsWith('00212')) p = p.slice(5);
  else if(p.startsWith('212')) p = p.slice(3);
  if(!p.startsWith('0')) p = '0'+p;
  return p;
}

const TRACK_STEPS = [
  {label:'قيد المعالجة', icon:'fa-receipt',      match:['قيد المعالجة','معالجة','جديد','pending','processing']},
  {label:'قيد التحضير',  icon:'fa-heart',        match:['قيد التحضير','تحضير','preparing']},
  {label:'تم الشحن',     icon:'fa-truck',        match:['تم الشحن','شحن','shipped','في الطريق']},
  {label:'تم التسليم',   icon:'fa-check-circle', match:['تم التسليم','تسليم','delivered','مكتمل']}
];
const TRACK_CANCELLED_KEYWORDS = ['ملغى','ملغي','إلغاء','cancelled','canceled'];

function getTrackStepIndex(status){
  const s = String(status||'').trim();
  if(TRACK_CANCELLED_KEYWORDS.some(k=>s.includes(k))) return -1;
  for(let i=TRACK_STEPS.length-1;i>=0;i--){
    if(TRACK_STEPS[i].match.some(k=>s.includes(k))) return i;
  }
  return 0;
}

function renderTrackOrderCard(o){
  const status = o.status || 'قيد المعالجة';
  const stepIdx = getTrackStepIndex(status);
  const isCancelled = stepIdx === -1;
  const itemsRaw = typeof o.items === 'string' ? o.items : (o.items||[]).map(it=>it.name+' x'+it.qty).join('، ');
  const items = escapeHtml(itemsRaw);

  const timelineHtml = isCancelled ? '' : `<div class="track-timeline">${
    TRACK_STEPS.map((st,i)=>`
      <div class="track-step ${i<=stepIdx?'done':''} ${i===stepIdx?'current':''}">
        <div class="line"></div>
        <div class="dot"><i class="fas ${st.icon}"></i></div>
        <div class="lbl">${st.label}</div>
      </div>`).join('')
  }</div>`;

  const cancelledHtml = isCancelled ? `<div class="track-cancelled-banner">
      <i class="fas fa-times-circle" style="margin-left:6px;"></i>
      تم إلغاء هاد الطلب. تواصلي معنا عبر واتساب إلا كان عندك سؤال.
    </div>` : '';

  const pillClass = isCancelled ? 'cancelled' : (stepIdx===3 ? 'done' : '');
  const pillLabel = isCancelled ? 'ملغى' : escapeHtml(status);
  const idHtml = o.orderId ? `<div dir="ltr" style="text-align:right;font-weight:800;letter-spacing:1px;color:var(--text-light);font-size:0.85rem;padding:0 4px 6px;">${escapeHtml(o.orderId)}</div>` : '';

  return `<div class="track-order-card">
    <div class="track-order-head">
      <span class="track-order-date"><i class="fas fa-calendar"></i>${escapeHtml(o.date||'')}</span>
      <span class="track-status-pill ${pillClass}">${pillLabel}</span>
    </div>
    ${idHtml}
    ${cancelledHtml}
    ${timelineHtml}
    <div class="track-order-body">
      <div class="track-items-txt">${items}</div>
      <div class="track-order-total">${Number(o.total)||0} درهم</div>
    </div>
  </div>`;
}

// طلباتك الأخيرة المحفوظة فهاد الجهاز (غير Order IDs)
function recentOrdersHtml(){
  const recent = (orders||[]).filter(o => o && /^SC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(o.orderId||''))).slice(0,3);
  if(!recent.length) return '';
  return `<div class="track-count">طلباتك الأخيرة فهاد الجهاز:</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:6px;">${
      recent.map(o=>`<button type="button" onclick="useTrackId('${o.orderId}')" style="direction:ltr;border:none;cursor:pointer;background:var(--blue-light);color:var(--blue-dark);font-weight:800;padding:9px 16px;border-radius:20px;font-family:inherit;">${o.orderId}</button>`).join('')
    }</div>`;
}

function openTrackModal(){
  const input = document.getElementById('trackIdInput');
  input.value='';
  document.getElementById('trackResults').innerHTML = recentOrdersHtml();
  document.getElementById('trackModal').classList.add('show');
  setTimeout(()=>input.focus(),150);
}

function useTrackId(id){
  document.getElementById('trackIdInput').value = id;
  trackOrderById();
}

// كيقبل: SC-7K3Q-X9M2 / sc7k3qx9m2 / 7K3QX9M2 ...
function normalizeOrderIdClient(v){
  let s = String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(s.length===10 && s.indexOf('SC')===0) s = s.slice(2);
  return s.length===8 ? s : '';
}

async function trackOrderById(){
  const input = document.getElementById('trackIdInput');
  const box = document.getElementById('trackResults');
  if(!input.value.trim()){ toast('أدخلي رقم الطلب أولا ❌','danger'); return; }

  const core = normalizeOrderIdClient(input.value);
  if(!core){
    box.innerHTML = `<div class="track-empty">
      <i class="fas fa-box-open"></i>
      رقم الطلب ما صحيحش. خاصو يكون بحال <span dir="ltr" style="font-weight:800;">SC-7K3Q-X9M2</span> (كتلقاه فالشاشة اللي ظهرات ملي كملتي الطلب).
    </div>`;
    return;
  }
  const formatted = 'SC-' + core.slice(0,4) + '-' + core.slice(4);
  input.value = formatted;

  box.innerHTML = '<div class="track-loading"><i class="fas fa-spinner fa-spin"></i>كنبحثو على الطلب ديالك...</div>';

  const res = await publicApi('trackOrder', { id: formatted });

  if(res.status === 'ok' && res.found){
    box.innerHTML = renderTrackOrderCard({
      orderId: res.orderId, date: res.date, status: res.orderStatus,
      items: res.items, total: res.total
    });
    return;
  }
  if(res.status === 'ok'){
    box.innerHTML = `<div class="track-empty">
      <i class="fas fa-box-open"></i>
      ما لقيناش طلب بهاد الرقم. تأكدي من الرقم، أو تواصلي معنا مباشرة عبر واتساب.
      <div class="track-empty-cta">
        <a href="https://wa.me/${WHATSAPP_NUMBER}" target="_blank" rel="noopener" class="send-btn" style="display:inline-flex;text-decoration:none;background:linear-gradient(135deg,#25d366,#128c7e);width:auto;padding:10px 24px;">
          <i class="fab fa-whatsapp"></i>&nbsp;تواصلي معنا
        </a>
      </div>
    </div>`;
    return;
  }
  if(res.message === 'too_many_attempts'){
    box.innerHTML = '<p style="color:var(--danger);text-align:center;">كثرو المحاولات. عاودي بعد شوية ♡</p>';
    return;
  }
  box.innerHTML = '<p style="color:var(--danger);text-align:center;">مشكل فالاتصال، حاولي مرة أخرى.</p>';
}

// ══════════════════════════════
//  Ripple Effect
// ══════════════════════════════
function initRippleEffect(){
  document.addEventListener('click', function(e){
    const btn = e.target.closest('button, .btn, .hero-btn, .send-btn, .checkout-btn, .save-product-btn, .login-btn');
    if(!btn) return;
    btn.classList.add('ripple-wrap');
    const rect = btn.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const circle = document.createElement('span');
    circle.className = 'ripple-circle';
    circle.style.width = circle.style.height = size + 'px';
    circle.style.left = (e.clientX - rect.left - size/2) + 'px';
    circle.style.top = (e.clientY - rect.top - size/2) + 'px';
    btn.appendChild(circle);
    setTimeout(()=>circle.remove(), 650);
  });
}

function debounce(fn, delay){
  let t;
  return function(...args){
    clearTimeout(t);
    t = setTimeout(()=>fn.apply(this,args), delay);
  };
}

function skeletonHTML(count){
  let html='';
  for(let i=0;i<count;i++){
    html += `<div class="product-card skeleton-card">
      <div class="skeleton-box" style="height:240px;"></div>
      <div class="card-body">
        <div class="skeleton-box" style="height:12px;width:40%;margin-bottom:8px;"></div>
        <div class="skeleton-box" style="height:16px;width:80%;margin-bottom:8px;"></div>
        <div class="skeleton-box" style="height:12px;width:60%;margin-bottom:14px;"></div>
        <div class="skeleton-box" style="height:38px;width:100%;border-radius:12px;"></div>
      </div>
    </div>`;
  }
  return html;
}
function showSkeletons(){
  const pg=document.getElementById('productsGrid');
  const fg=document.getElementById('featuredGrid');
  if(pg && !pg.children.length) pg.innerHTML = skeletonHTML(8);
  if(fg && !fg.children.length) fg.innerHTML = skeletonHTML(4);
}

// ══════════════════════════════
//  تحسين الصور (Feature 04)
//  كنستعملو نسخة WebP خفيفة من images/opt/ ، وإلا ما لقيناهاش كنرجعو للصورة الأصلية
// ══════════════════════════════
function optImg(path){
  const m = String(path||'').match(/^images\/([^\/]+)\.(jpe?g|png)$/i);
  return m ? 'images/opt/' + m[1] + '.webp' : path;
}
function imgFallback(el, orig, cat, h){
  if(!el.dataset.fb && orig && el.getAttribute('src') !== orig){
    el.dataset.fb = '1';
    el.src = orig;
    return;
  }
  if(cat){ el.parentElement.innerHTML = phHTML(cat, h); }
  else { el.style.display = 'none'; }
}

function productImg(p,h){
  if(p.img){
    return `<img src="${optImg(p.img)}" alt="${p.name}" width="800" height="800" loading="lazy" decoding="async" style="width:100%;height:${h}px;object-fit:cover;" onload="this.classList.add('loaded')" onerror="imgFallback(this,'${p.img}','${p.cat}','${h}')">`;
  }
  return phHTML(p.cat,h);
}
function phHTML(cat,h){
  const icon = CAT_ICONS[cat]||'🧶';
  return `<div class="img-ph" style="height:${h}px;"><div style="font-size:3rem;">${icon}</div><span>${CAT_LABELS[cat]||cat}</span></div>`;
}

function stockLabel(s){
  if(s===0) return '<span class="stock-badge out">نفد المخزون</span>';
  if(s<5)   return `<span class="stock-badge low urgent-pulse">باقي ${s} فقط!</span>`;
  return '<span class="stock-badge">متوفر ✓</span>';
}

// ✅ 5 صور بدل 3
function getProductImages(p){
  return [p.img, p.img2, p.img3, p.img4, p.img5].filter(Boolean);
}

function createCard(p){
  const hasSale = p.onSale || (p.oldPrice && p.oldPrice > p.price);
  const outOfStock = p.stock===0;
  const div=document.createElement('div');
  div.className='product-card';
  div.innerHTML=`
    <div class="card-img-wrap" onclick="openProductPage(${p.id})">
      ${productImg(p,240)}
      ${hasSale?'<div class="card-badge sale">تخفيض</div>':''}
      <div class="quick-view-btn"><span><i class="fas fa-eye" style="margin-left:6px;"></i>عرض المنتج</span></div>
    </div>
    <div class="card-body">
      <div class="card-cat">${CAT_ICONS[p.cat]||'🧶'} ${CAT_LABELS[p.cat]||p.cat}</div>
      <h3>${p.name}</h3>
      <p>${p.desc}</p>
      <div class="card-price-row">
        <span class="price-now">${p.price} درهم</span>
        ${p.oldPrice&&p.oldPrice>p.price?`<span class="price-old">${p.oldPrice} درهم</span>`:''}
        ${stockLabel(p.stock)}
      </div>
      <button class="add-btn" onclick="event.stopPropagation();addToCart(${p.id})" ${outOfStock?'disabled':''}>
        ${outOfStock?'نفد المخزون':'أضف إلى السلة ♡'}
      </button>
    </div>
  `;
  return div;
}

const REAL_CATEGORIES = ['keychains','dolls','flowers','accessories'];

function renderProducts(){
  const grid=document.getElementById('productsGrid');
  const q=(document.getElementById('searchInput')||{}).value||(document.getElementById('quickSearchInput')||{}).value||'';

  let list=products.filter(p=>{
    let catOk;
    if(currentFilter==='all')       catOk=true;
    else if(currentFilter==='new')  catOk=true;
    else if(currentFilter==='sale') catOk = p.onSale || (p.oldPrice && p.oldPrice > p.price);
    else catOk = String(p.cat).toLowerCase()===currentFilter;
    const qOk=!q||p.name.toLowerCase().includes(q.toLowerCase())||p.desc.includes(q);
    return catOk&&qOk;
  });

  if(currentFilter==='new') list = list.slice().reverse();

  grid.innerHTML='';
  list.forEach((p,i)=>{
    const card=createCard(p);
    card.style.animationDelay=(i*0.05)+'s';
    grid.appendChild(card);
  });
  if(!list.length){
    grid.innerHTML='<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--text-light);"><i class="fas fa-search" style="font-size:3rem;margin-bottom:12px;display:block;opacity:0.3;"></i>لا توجد منتجات مطابقة</div>';
  }
}

function renderFeatured(){
  const grid=document.getElementById('featuredGrid');
  const featured=products.slice(-8).reverse();
  grid.innerHTML='';
  featured.forEach((p,i)=>{
    const card=createCard(p);
    card.style.animationDelay=(i*0.06)+'s';
    grid.appendChild(card);
  });
}

function setFilter(btn){
  document.querySelectorAll('.filter-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  currentFilter=btn.dataset.cat;
  renderProducts();
}
function applyFilters(){renderProducts();}
const debouncedApplyFilters = debounce(applyFilters, 300);

// ══ صفحة تفاصيل المنتج ══
function openProductPage(id){
  const p=products.find(x=>x.id===id);
  if(!p)return;
  currentProductId=id;
  renderProductDetail(p);
  prepareProductReviews(id);
  showPage('detail');
}

function renderProductDetail(p){
  const imgs = getProductImages(p);
  const mainWrap = document.getElementById('detailMainImgWrap');
  if(imgs.length){
    mainWrap.innerHTML = `<img id="detailMainImg" src="${optImg(imgs[0])}" data-full="${imgs[0]}" alt="${p.name}" width="800" height="800" decoding="async" onclick="openZoom(this.dataset.full || this.src)" onerror="imgFallback(this,'${imgs[0]}','${p.cat}',380)">`;
  } else {
    mainWrap.innerHTML = phHTML(p.cat,380);
  }
  const thumbsWrap = document.getElementById('detailThumbs');
  if(imgs.length>1){
    thumbsWrap.innerHTML = imgs.map((src,i)=>`<img src="${optImg(src)}" width="64" height="64" decoding="async" class="modal-thumb${i===0?' active':''}" onclick="switchDetailImg('${src}',this)" onerror="imgFallback(this,'${src}')">`).join('');
  } else {
    thumbsWrap.innerHTML = '';
  }
  document.getElementById('detailCat').textContent=(CAT_ICONS[p.cat]||'🧶')+' '+(CAT_LABELS[p.cat]||p.cat);
  document.getElementById('detailName').textContent=p.name;
  document.getElementById('detailDesc').textContent=p.desc;
  document.getElementById('detailPrice').textContent=p.price;
  const oldEl=document.getElementById('detailOld');
  oldEl.textContent=p.oldPrice&&p.oldPrice>p.price?p.oldPrice+' درهم':'';
  document.getElementById('detailStock').innerHTML=stockLabel(p.stock);
  const addBtn=document.getElementById('detailAddBtn');
  addBtn.disabled=p.stock===0;
  addBtn.textContent=p.stock===0?'نفد المخزون':'أضف إلى السلة ♡';
}

function switchDetailImg(src,el){
  const main=document.getElementById('detailMainImg');
  if(!main) return;
  const pr=products.find(x=>x.id===currentProductId);
  main.removeAttribute('data-fb');
  main.dataset.full=src;
  main.onerror=function(){ imgFallback(main,src,pr?pr.cat:'',380); };
  main.src=optImg(src);
  document.querySelectorAll('#detailThumbs .modal-thumb').forEach(t=>t.classList.remove('active'));
  el.classList.add('active');
}

function detailAddToCart(){ addToCart(currentProductId); }
function shareProductDetail(){ shareProduct(); }

function openZoom(src){
  document.getElementById('zoomImg').src=src;
  document.getElementById('zoomOverlay').classList.add('show');
}
function closeZoom(){
  document.getElementById('zoomOverlay').classList.remove('show');
}

function openModal(id){
  const p=products.find(x=>x.id===id);
  if(!p)return;
  currentProductId=id;
  const imgWrap=document.getElementById('modalImgWrap');
  const imgs = getProductImages(p);
  if(imgs.length>1){
    imgWrap.innerHTML = `
      <img id="modalMainImg" src="${imgs[0]}" alt="${p.name}" style="width:100%;height:280px;object-fit:cover;" onerror="this.parentElement.innerHTML=phHTML('${p.cat}',280)">
      <div class="modal-thumbs">
        ${imgs.map((src,i)=>`<img src="${src}" class="modal-thumb${i===0?' active':''}" onclick="switchModalImg('${src}',this)">`).join('')}
      </div>`;
  } else {
    imgWrap.innerHTML=productImg(p,280);
  }
  document.getElementById('modalCat').textContent=(CAT_ICONS[p.cat]||'🧶')+' '+(CAT_LABELS[p.cat]||p.cat);
  document.getElementById('modalName').textContent=p.name;
  document.getElementById('modalDesc').textContent=p.desc;
  document.getElementById('modalPrice').textContent=p.price;
  const oldEl=document.getElementById('modalOld');
  oldEl.textContent=p.oldPrice&&p.oldPrice>p.price?p.oldPrice+' درهم':'';
  document.getElementById('modalStock').innerHTML=stockLabel(p.stock);
  const addBtn=document.getElementById('modalAddBtn');
  addBtn.disabled=p.stock===0;
  addBtn.textContent=p.stock===0?'نفد المخزون':'أضف إلى السلة ♡';
  document.getElementById('productModal').classList.add('show');
}
function switchModalImg(src,el){
  document.getElementById('modalMainImg').src=src;
  document.querySelectorAll('.modal-thumb').forEach(t=>t.classList.remove('active'));
  el.classList.add('active');
}
function modalAddToCart(){ addToCart(currentProductId); closeModal('productModal'); }
function closeModal(id){document.getElementById(id).classList.remove('show');}

function shareProduct(){
  const p=products.find(x=>x.id===currentProductId);
  if(!p)return;
  const text = `شوفي هاد المنتج الزوين من SAMA CROCHET ♡\n${p.name} - ${p.price} درهم`;
  const url = location.href.split('#')[0];
  if(navigator.share){
    navigator.share({title:p.name, text, url}).catch(()=>{});
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(text+'\n'+url)}`,'_blank');
  }
}

// ══════════════════════════════
//  CART
// ══════════════════════════════
function addToCart(id){
  const p=products.find(x=>x.id===id);
  if(!p||p.stock===0){toast('نفد المخزون ❌','danger');return;}
  const ex=cart.find(x=>x.id===id);
  if(ex){ex.qty++;} else{cart.push({id:p.id,name:p.name,price:p.price,img:p.img,cat:p.cat,qty:1});}
  saveCart();updateBadge();
  toast(`تم إضافة "${p.name}" ♡`,'');
}

function cartTotal(){return cart.reduce((s,i)=>s+i.price*i.qty,0);}

function setActivebnav(page){
  document.querySelectorAll('.bnav-btn').forEach(b=>b.classList.remove('active'));
  const el=document.getElementById('bnav-'+page);
  if(el) el.classList.add('active');
}

function updateBadge(){
  const n=cart.reduce((s,i)=>s+i.qty,0);
  document.getElementById('cartBadge').textContent=n;
  document.getElementById('fabBadge').textContent=n;
  const bb=document.getElementById('bnavBadge');
  if(bb){ bb.textContent=n; bb.style.display=n>0?'flex':'none'; }
}

function openCart(){
  renderCart();
  document.getElementById('cartSidebar').classList.add('open');
  document.getElementById('overlay').classList.add('show');
}
function closeCart(){
  document.getElementById('cartSidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('show');
}

function renderCart(){
  const el=document.getElementById('cartItems');
  document.getElementById('cartTotal').textContent=cartTotal();
  if(!cart.length){
    el.innerHTML='<div class="cart-empty"><i class="fas fa-shopping-cart"></i>السلة فارغة حالياً ♡</div>';
    return;
  }
  el.innerHTML='';
  cart.forEach((item,i)=>{
    const div=document.createElement('div');
    div.className='cart-item';
    div.innerHTML=`
      ${item.img?`<img src="${optImg(item.img)}" alt="${item.name}" width="72" height="72" decoding="async" onerror="imgFallback(this,'${item.img}')">`:`<div style="width:72px;height:72px;border-radius:12px;background:var(--blue-light);display:flex;align-items:center;justify-content:center;font-size:1.8rem;flex-shrink:0;">${CAT_ICONS[item.cat]||'🧶'}</div>`}
      <div class="cart-item-info">
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-price">${item.price*item.qty} درهم</div>
        <div class="qty-row">
          <button class="qty-btn" onclick="changeQty(${i},-1)">−</button>
          <span class="qty-num">${item.qty}</span>
          <button class="qty-btn" onclick="changeQty(${i},1)">+</button>
          <button class="del-btn" onclick="removeFromCart(${i})"><i class="fas fa-trash"></i></button>
        </div>
      </div>
    `;
    el.appendChild(div);
  });
}

function changeQty(i,d){
  cart[i].qty+=d;
  if(cart[i].qty<=0)cart.splice(i,1);
  saveCart();updateBadge();renderCart();
}
function removeFromCart(i){ cart.splice(i,1);saveCart();updateBadge();renderCart(); }

// ══════════════════════════════
//  CHECKOUT
// ══════════════════════════════
function openCheckout(){
  if(!cart.length){toast('السلة فارغة ♡','danger');return;}
  closeCart();
  document.getElementById('checkoutModal').classList.add('show');
  updateCheckoutTotals();
  loadDeliveryRates();
}

async function sendOrder(){
  if(orderInFlight) return;
  if(!deliveryRatesLoaded){
    const loaded = await loadDeliveryRates(true);
    if(!loaded){toast('تعذر تحميل رسوم التوصيل. تحققي من الاتصال ثم أعيدي المحاولة ❌','danger');return;}
  }
  const name=document.getElementById('ordName').value.trim();
  const phone=document.getElementById('ordPhone').value.trim();
  const city=document.getElementById('ordCity').value.trim();
  const addr=document.getElementById('ordAddr').value.trim();
  const coupon=document.getElementById('ordCoupon').value.trim().toUpperCase();
  const notes=document.getElementById('ordNotes').value.trim();
  if(!name||!phone||!city||!addr){toast('يرجى ملء جميع الحقول المطلوبة ♡','danger');return;}
  if(!selectedDeliveryRate()){toast('اختاري مدينة متاحة من القائمة ❌','danger');return;}
  if(!cart.length){toast('السلة فارغة ♡','danger');return;}

  const btn=document.getElementById('sendOrderBtn');
  const btnHtml=btn?btn.innerHTML:'';
  orderInFlight=true;
  if(btn){btn.disabled=true;btn.innerHTML='<i class="fas fa-spinner fa-spin"></i> جاري تسجيل الطلب...';}

  if(!pendingClientRef) pendingClientRef=newClientRef();
  const dateStr=new Date().toLocaleDateString('ar-MA');

  // كنصيفطو غير id و qty. الأثمنة كيحسبها السيرفر.
  const res=await publicApi('addOrder',{
    name, phone, city, address:addr,
    notes: coupon ? `[كود: ${coupon}] ${notes}` : notes,
    items: cart.map(i=>({id:i.id, qty:i.qty})),
    date: dateStr,
    clientRef: pendingClientRef
  }, 30000);

  orderInFlight=false;
  if(btn){btn.disabled=false;btn.innerHTML=btnHtml;}

  if(res && res.status==='ok' && res.orderId){
    pendingClientRef=null;
    const lines=Array.isArray(res.items)?res.items:[];
    const serverItemsSubtotal=Number(res.itemsSubtotal)||0;
    const serverDeliveryFee=Number(res.deliveryFee)||0;
    const serverTotal=Number(res.total)||0;
    const priceChanged=serverItemsSubtotal!==cartTotal();
    const msg=buildOrderWhatsAppMessage({orderId:res.orderId,name,phone,city,addr,coupon,notes,lines,itemsSubtotal:serverItemsSubtotal,deliveryFee:serverDeliveryFee,total:serverTotal});

    // نسخة خفيفة فهاد الجهاز (بلا اسم ولا هاتف ولا عنوان)
    orders.unshift({orderId:res.orderId,date:dateStr,total:serverTotal,
      items:lines.map(l=>({name:l.name,qty:l.qty,price:l.price})),status:'قيد المعالجة'});
    orders=orders.slice(0,20);
    saveOrders();

    cart=[];saveCart();updateBadge();
    closeModal('checkoutModal');
    showOrderSuccess(res.orderId,msg,priceChanged,serverItemsSubtotal,serverDeliveryFee,serverTotal);
    return;
  }
  handleOrderError(res,{name,phone,city,addr,coupon,notes});
}

function sendContactMsg(){
  const name=document.getElementById('ctName').value.trim();
  const phone=document.getElementById('ctPhone').value.trim();
  const msg=document.getElementById('ctMsg').value.trim();
  if(!name||!msg){toast('يرجى كتابة اسمك ورسالتك','danger');return;}
  let txt=`مرحبا، أنا *${name}*`;
  if(phone)txt+=` (${phone})`;
  txt+=`\n\n${msg}\n\n— من موقع SAMA CROCHET ♡`;
  window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(txt)}`,'_blank');
  toast('تم فتح واتساب ♡','success');
}

// ══════════════════════════════
//  الوضع الليلي
// ══════════════════════════════
function initDarkMode(){
  const saved = localStorage.getItem('sama_theme');
  if(saved==='dark'){
    document.documentElement.setAttribute('data-theme','dark');
  }
  updateDarkModeBtn();
}
function toggleDarkMode(){
  const isDark = document.documentElement.getAttribute('data-theme')==='dark';
  if(isDark){
    document.documentElement.removeAttribute('data-theme');
    localStorage.setItem('sama_theme','light');
  } else {
    document.documentElement.setAttribute('data-theme','dark');
    localStorage.setItem('sama_theme','dark');
  }
  updateDarkModeBtn();
}
function updateDarkModeBtn(){
  const btn = document.getElementById('darkModeBtn');
  if(!btn) return;
  const isDark = document.documentElement.getAttribute('data-theme')==='dark';
  btn.innerHTML = isDark
    ? '<i class="fas fa-sun"></i> الوضع النهاري'
    : '<i class="fas fa-moon"></i> الوضع الليلي';
}

// ══════════════════════════════
//  ADMIN
// ══════════════════════════════
async function adminLogin(){
  const pass=document.getElementById('adminPass').value;
  try {
    const res = await fetch(SHEET_API + '?action=checkLogin&password=' + encodeURIComponent(pass) + '&_ts=' + Date.now(), { cache: 'no-store' });
    const data = await res.json();
    if(data.status === 'ok'){
      adminPassword = pass;
      document.getElementById('adminLogin').style.display='none';
      document.getElementById('adminPanel').classList.add('show');
      loadAdminData();
    } else {
      toast('كلمة السر خاطئة ❌','danger');
      document.getElementById('adminPass').value='';
    }
  } catch(e) {
    toast('مشكل فالاتصال، حاولي مرة أخرى ❌','danger');
  }
}

function adminLogout(){
  adminPassword = '';
  document.getElementById('adminPanel').classList.remove('show');
  document.getElementById('adminLogin').style.display='flex';
  document.getElementById('adminPass').value='';
  showPage('home');
}

function adminTab(name,btn){
  document.querySelectorAll('.admin-tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.admin-section').forEach(s=>s.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('sec-'+name).classList.add('active');
  if(name==='overview') loadOverview();
  if(name==='products') loadProductsTable();
  if(name==='orders') loadOrders();
  if(name==='delivery') loadDeliveryRates();
  if(name==='reviews') loadReviewsAdmin();
  if(name==='stock') loadStock();
}

function loadAdminData(){loadOverview();}

function loadOverview(){
  document.getElementById('st-total').textContent=products.length;
  document.getElementById('st-instock').textContent=products.filter(p=>p.stock>0).length;
  document.getElementById('st-low').textContent=products.filter(p=>p.stock>0&&p.stock<5).length;
  document.getElementById('st-orders').textContent=orders.length;
  const tb=document.getElementById('overviewTable');
  tb.innerHTML=products.map(p=>`
    <tr>
      <td><strong>${p.name}</strong></td>
      <td>${CAT_LABELS[p.cat]||p.cat}</td>
      <td>${p.price} درهم</td>
      <td>${p.stock}</td>
      <td>${stockLabel(p.stock)}</td>
    </tr>
  `).join('');
}

function loadProductsTable(){
  const tb=document.getElementById('productsTable');
  tb.innerHTML=products.map(p=>`
    <tr>
      <td>${p.img?`<img src="${optImg(p.img)}" width="50" height="50" loading="lazy" decoding="async" style="width:50px;height:50px;border-radius:8px;object-fit:cover;" onload="this.classList.add('loaded')" onerror="imgFallback(this,'${p.img}')">`:`<div style="width:50px;height:50px;border-radius:8px;background:var(--blue-light);display:flex;align-items:center;justify-content:center;font-size:1.5rem;">${CAT_ICONS[p.cat]||'🧶'}</div>`}</td>
      <td><strong>${p.name}</strong></td>
      <td>${CAT_LABELS[p.cat]||p.cat}</td>
      <td>${p.price} درهم</td>
      <td>${p.stock}</td>
      <td>
        <button class="action-btn edit-btn" onclick="openEdit(${p.id})">✏️ تعديل</button>
        <button class="action-btn del-action-btn" onclick="deleteProductAdmin(${p.id})">🗑️ حذف</button>
      </td>
    </tr>
  `).join('');
}

function openEdit(id){
  const p=products.find(x=>x.id===id);if(!p)return;
  document.getElementById('editId').value=p.id;
  document.getElementById('editName').value=p.name;
  document.getElementById('editCat').value=p.cat;
  document.getElementById('editPrice').value=p.price;
  document.getElementById('editOldPrice').value=p.oldPrice||'';
  document.getElementById('editStock').value=p.stock;
  document.getElementById('editDesc').value=p.desc;
  document.getElementById('editImgUrl').value=p.img||'';
  document.getElementById('editImg2').value=p.img2||'';
  document.getElementById('editImg3').value=p.img3||'';
  document.getElementById('editImg4').value=p.img4||'';
  document.getElementById('editImg5').value=p.img5||'';
  const onSaleEl = document.getElementById('editOnSale');
  if(onSaleEl) onSaleEl.checked = !!p.onSale;
  document.getElementById('editModal').classList.add('show');
}

async function saveEdit(){
  const id=parseInt(document.getElementById('editId').value);
  const p=products.find(x=>x.id===id);if(!p)return;
  p.name=document.getElementById('editName').value.trim();
  p.cat=document.getElementById('editCat').value;
  p.price=parseFloat(document.getElementById('editPrice').value)||p.price;
  p.oldPrice=parseFloat(document.getElementById('editOldPrice').value)||0;
  p.stock=parseInt(document.getElementById('editStock').value)||0;
  p.desc=document.getElementById('editDesc').value.trim();
  p.img=document.getElementById('editImgUrl').value.trim();
  p.img2=document.getElementById('editImg2').value.trim();
  p.img3=document.getElementById('editImg3').value.trim();
  p.img4=document.getElementById('editImg4').value.trim();
  p.img5=document.getElementById('editImg5').value.trim();
  const onSaleEl = document.getElementById('editOnSale');
  p.onSale = onSaleEl ? onSaleEl.checked : p.onSale;
  saveProducts();
  const res = await apiCall('updateProduct', {...p, onsale: p.onSale});
  if (res && res.status !== 'error') {
    closeModal('editModal');loadProductsTable();
    toast('تم حفظ التعديلات ✓','success');
  }
}

async function deleteProductAdmin(id){
  if(!confirm('هل تريد حذف هذا المنتج نهائياً؟'))return;
  const res = await apiCall('deleteProduct', {id});
  if (res && res.status !== 'error') {
    products=products.filter(p=>p.id!==id);
    saveProducts();
    loadProductsTable();loadOverview();
    toast('تم الحذف ✓','danger');
  }
}

function loadStock(){
  const tb=document.getElementById('stockTable');
  tb.innerHTML=products.map(p=>`
    <tr>
      <td><strong>${p.name}</strong></td>
      <td>${CAT_LABELS[p.cat]||p.cat}</td>
      <td>${stockLabel(p.stock)}</td>
      <td>
        <div style="display:flex;align-items:center;gap:8px;">
          <button class="qty-btn" onclick="updateStock(${p.id},-1)">−</button>
          <span style="min-width:30px;text-align:center;font-weight:700;">${p.stock}</span>
          <button class="qty-btn" onclick="updateStock(${p.id},1)">+</button>
        </div>
      </td>
    </tr>
  `).join('');
}

async function updateStock(id,d){
  const p=products.find(x=>x.id===id);if(!p)return;
  p.stock=Math.max(0,p.stock+d);
  saveProducts();loadStock();loadOverview();
  await apiCall('updateProduct', {...p, onsale: p.onSale});
}

// ══════════════════════════════
//  ADD PRODUCT
// ══════════════════════════════
function changeAddQty(d){
  const el=document.getElementById('addStock');
  el.value=Math.max(0,parseInt(el.value||0)+d);
}

async function saveNewProduct(){
  const name=document.getElementById('addName').value.trim();
  const cat=document.getElementById('addCat').value;
  const price=parseFloat(document.getElementById('addPrice').value);
  const oldPrice=parseFloat(document.getElementById('addOldPrice').value)||0;
  const stock=parseInt(document.getElementById('addStock').value)||0;
  const desc=document.getElementById('addDesc').value.trim();
  const img=document.getElementById('addImgUrl').value.trim();
  const img2=document.getElementById('addImg2').value.trim();
  const img3=document.getElementById('addImg3').value.trim();
  const img4=document.getElementById('addImg4').value.trim();
  const img5=document.getElementById('addImg5').value.trim();
  const onSaleEl = document.getElementById('addOnSale');
  const onSale = onSaleEl ? onSaleEl.checked : false;
  if(!name||!price){toast('يرجى إدخال الاسم والسعر','danger');return;}
  const newP={ id:Date.now(), cat, name, desc, price, oldPrice, stock, img, img2, img3, img4, img5, onSale };
  const res = await apiCall('addProduct', {...newP, onsale: onSale});
  if (res && res.status !== 'error') {
    products.unshift(newP);saveProducts();
    toast('تم إضافة المنتج ✓','success');
    document.getElementById('addName').value='';
    document.getElementById('addPrice').value='';
    document.getElementById('addOldPrice').value='';
    document.getElementById('addStock').value='10';
    document.getElementById('addDesc').value='';
    document.getElementById('addImgUrl').value='';
    document.getElementById('addImg2').value='';
    document.getElementById('addImg3').value='';
    document.getElementById('addImg4').value='';
    document.getElementById('addImg5').value='';
    if(onSaleEl) onSaleEl.checked=false;
    loadProductsTable();loadOverview();
  }
}

// ══════════════════════════════
//  TOAST
// ══════════════════════════════
function toast(msg,type){
  const c=document.getElementById('toastContainer');
  const t=document.createElement('div');
  t.className='toast'+(type?' '+type:'');
  t.textContent=msg;
  c.appendChild(t);
  setTimeout(()=>t.remove(),3000);
}

// ══════════════════════════════
//  SCROLL & MISC
// ══════════════════════════════
function scrollToTop(){window.scrollTo({top:0,behavior:'smooth'});}
window.addEventListener('scroll',()=>{
  const fab=document.getElementById('fabTop');
  fab.classList.toggle('show',window.scrollY>400);
});

// ══════════════════════════════
//  SECRET LONG PRESS ON LOGO
// ══════════════════════════════
(function(){
  const logo = document.getElementById('logoArea');
  let pressTimer = null;
  const DURATION = 2000;

  function startPress(){ pressTimer = setTimeout(()=>{ showPage('admin'); }, DURATION); }
  function cancelPress(){ if(pressTimer){ clearTimeout(pressTimer); pressTimer = null; } }

  logo.addEventListener('touchstart', startPress, {passive:true});
  logo.addEventListener('touchend',   cancelPress);
  logo.addEventListener('touchmove',  cancelPress);
  logo.addEventListener('mousedown',  startPress);
  logo.addEventListener('mouseup',    cancelPress);
  logo.addEventListener('mouseleave', cancelPress);
  logo.addEventListener('contextmenu', e => e.preventDefault());
})();

// ══ Init ══
loadProductsFromCloud();
loadReviews().then(renderHomeReviews);
updateBadge();
initRippleEffect();
initDarkMode();

document.getElementById('quickSearchInput').addEventListener('input', debounce(function(){
  if(!document.getElementById('page-products').classList.contains('active')){
    showPage('products');
  }
  const mainSearch = document.getElementById('searchInput');
  if(mainSearch) mainSearch.value = this.value;
  renderProducts();
}, 300));
