/* app_map.js
   Updated frontend logic:
   - can load backend response from /plan-route (current UI behavior)
   - or accept pasted JSON (your sample) and render on the map
   - supports route highlighting, toggling, and per-leg baseline vs predicted time
   - ENHANCED: Real routing with OSRM, driver tracking, and delivery optimization
*/

const apiRoot = ''; // leave blank to call same origin

function el(q){ return document.querySelector(q); }

// =================================== 
// ENHANCED ROUTING WITH OSRM
// ===================================

// Global routing configuration
const OSRM_SERVER = 'https://router.project-osrm.org';
const MAPBOX_ACCESS_TOKEN = 'pk.eyJ1IjoiYXRoeTE2IiwiYSI6ImNtZnYwcjRxcDAybDkyeHM4dWhjc2FjMDYifQ.4XM1ODln4UmnJhxGJ4yisQ'; // Your token
let routingService = 'osrm';
let deliveryDrivers = new Map();
let currentRouteGeometry = new Map();

// Get actual route using OSRM or Mapbox
async function getActualRoute(waypoints, profile = 'driving') {
    try {
        if (routingService === 'mapbox' && MAPBOX_ACCESS_TOKEN !== 'YOUR_MAPBOX_TOKEN') {
            return await getMapboxRoute(waypoints, profile);
        } else {
            return await getOSRMRoute(waypoints, profile);
        }
    } catch (error) {
        console.error('Routing error:', error);
        return createFallbackRoute(waypoints);
    }
}

// ===================================
// ULTRA-DETAILED ROUTING WITH OSRM (Google Maps Style)
// ===================================

// Enhanced OSRM with maximum detail
async function getOSRMRoute(waypoints, profile = 'driving') {
  console.log('🔥 DEBUG: getOSRMRoute called with waypoints:', waypoints);
  
  const coordinates = waypoints.map(wp => `${wp.lon},${wp.lat}`).join(';');
  console.log('📍 Coordinates string:', coordinates);
  
  // Enhanced OSRM URL with maximum detail
  const url = `${OSRM_SERVER}/route/v1/${profile}/${coordinates}?overview=full&geometries=geojson&steps=true&annotations=true`;
  
  console.log('🌐 OSRM Request URL:', url);
  
  try {
      const response = await fetch(url);
      console.log('📡 OSRM Response status:', response.status);
      
      if (!response.ok) {
          throw new Error(`OSRM API error: ${response.status} ${response.statusText}`);
      }
      
      const data = await response.json();
      console.log('📦 OSRM Full Response:', data);
      
      if (data.code !== 'Ok') {
          console.error('❌ OSRM Error Code:', data.code, data.message);
          throw new Error(`OSRM routing failed: ${data.message || data.code}`);
      }
      
      const route = data.routes[0];
      console.log('🗺️ Route found:', route);
      
      if (!route.geometry || !route.geometry.coordinates) {
          console.error('❌ No geometry in route');
          throw new Error('No route geometry returned');
      }
      
      // Convert coordinates to [lat, lon] format
      const geometry = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);
      console.log(`✅ SUCCESS: Got ${geometry.length} route points`);
      console.log('📍 First 5 points:', geometry.slice(0, 5));
      console.log('📍 Last 5 points:', geometry.slice(-5));
      
      return {
          geometry: geometry,
          distance: route.distance,
          duration: route.duration,
          steps: route.legs?.flatMap(leg => leg.steps || []) || []
      };
      
  } catch (error) {
      console.error('🚨 OSRM Request failed:', error);
      console.error('🚨 URL was:', url);
      throw error;
  }
}


// Enhanced route creation for individual store-to-customer segments
async function createDetailedDeliveryRoute(orders) {
  console.log('🚚 Creating detailed delivery routes for', orders.length, 'orders');
  
  const allRouteSegments = [];
  
  for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      
      console.log(`📦 Processing Order ${i + 1}: ${order.order_id}`);
      
      // Create route: Store → Customer (individual detailed route)
      const storeToCustomerWaypoints = [
          { lat: order.store.lat, lon: order.store.lon, type: 'pickup', id: order.store.id },
          { lat: order.customer.lat, lon: order.customer.lon, type: 'delivery', id: order.customer.id }
      ];
      
      try {
          console.log(`🗺️ Getting detailed route: Store → Customer for ${order.order_id}`);
          const detailedRoute = await getOSRMRoute(storeToCustomerWaypoints);
          
          allRouteSegments.push({
              order_id: order.order_id,
              route_type: 'store_to_customer',
              waypoints: storeToCustomerWaypoints,
              geometry: detailedRoute.geometry,
              distance: detailedRoute.distance,
              duration: detailedRoute.duration,
              steps: detailedRoute.steps,
              color: COLORS[i % COLORS.length]
          });
          
          console.log(`✅ Order ${order.order_id}: ${(detailedRoute.distance/1000).toFixed(2)}km, ${Math.round(detailedRoute.duration/60)}min`);
          
      } catch (error) {
          console.error(`❌ Failed to get route for ${order.order_id}:`, error);
          
          // Fallback to straight line
          allRouteSegments.push({
              order_id: order.order_id,
              route_type: 'store_to_customer_fallback',
              waypoints: storeToCustomerWaypoints,
              geometry: [
                  [order.store.lat, order.store.lon],
                  [order.customer.lat, order.customer.lon]
              ],
              distance: haversine(order.store, order.customer),
              duration: haversine(order.store, order.customer) / 30 * 3600,
              steps: [],
              color: COLORS[i % COLORS.length]
          });
      }
      
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 200));
  }
  
  return allRouteSegments;
}


async function getMapboxRoute(waypoints, profile = 'driving-traffic') {
    const coordinates = waypoints.map(wp => `${wp.lon},${wp.lat}`).join(';');
    const url = `https://api.mapbox.com/directions/v5/mapbox/${profile}/${coordinates}?overview=full&geometries=geojson&steps=true&access_token=${MAPBOX_ACCESS_TOKEN}`;
    
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Mapbox API error: ${response.statusText}`);
    }
    
    const data = await response.json();
    if (!data.routes || data.routes.length === 0) {
        throw new Error('No routes found from Mapbox');
    }
    
    const route = data.routes[0];
    return {
        geometry: route.geometry.coordinates.map(coord => [coord[1], coord[0]]),
        distance: route.distance,
        duration: route.duration,
        steps: route.legs.flatMap(leg => leg.steps || [])
    };
}

function createFallbackRoute(waypoints) {
    const geometry = waypoints.map(wp => [wp.lat, wp.lon]);
    let totalDistance = 0;
    let totalTime = 0;
    
    for (let i = 1; i < waypoints.length; i++) {
        const dist = haversine(waypoints[i-1], waypoints[i]);
        totalDistance += dist;
        totalTime += (dist / 30) * 3600; // 30 km/h average
    }
    
    return { geometry, distance: totalDistance, duration: totalTime, steps: [] };
}

// --- Orders UI helpers (keeps your original order inputs, adds address fields) ---
function createOrderRow(idx){
  const div = document.createElement('div'); div.className='order-row';
  div.innerHTML = `
    <input placeholder="order id" data-name="order_id" value="o${idx+1}"/>
    <input placeholder="store address (Pune)" data-name="store_addr"/>
    <input placeholder="store lat" data-name="store_lat"/>
    <input placeholder="store lon" data-name="store_lon"/>
    <input placeholder="customer address (Pune)" data-name="cust_addr"/>
    <input placeholder="cust lat" data-name="cust_lat"/>
    <input placeholder="cust lon" data-name="cust_lon"/>
    <button data-action="remove">Remove</button>
  `;
  div.querySelector('[data-action="remove"]').onclick = ()=>div.remove();
  // hook address change -> geocode this row
  const sAddrEl = div.querySelector('[data-name="store_addr"]');
  const cAddrEl = div.querySelector('[data-name="cust_addr"]');
  const trigger = debounce(async ()=>{ await geocodeRow(div); }, 400);
  sAddrEl.addEventListener('change', trigger); sAddrEl.addEventListener('blur', trigger);
  cAddrEl.addEventListener('change', trigger); cAddrEl.addEventListener('blur', trigger);
  // ensure visibility mode on new rows
  try{ requestAnimationFrame(updateCoordsVisibility); }catch(_){ /* noop */ }
  return div;
}

function addOrder(){
  const container = el('#orders-container');
  const idx = container.children.length;
  container.appendChild(createOrderRow(idx));
}

el('#add-order').onclick = addOrder;

// Geocode a free-text address using the advanced backend service
async function geocodePuneAddress(addr){
  if(!addr || addr.trim()==='') return null;
  
  try {
    const response = await fetch('/geocode-advanced', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: addr.trim() })
    });
    
    const data = await response.json();
    
    if (data.status === 'success' && data.result) {
      return {
        lat: data.result.latitude,
        lon: data.result.longitude,
        display_name: data.result.address,
        confidence: data.result.confidence,
        source: data.result.source
      };
    } else {
      console.warn('Geocoding failed:', data.error);
      // Fallback to Nominatim if backend fails
      return await geocodePuneAddressFallback(addr);
    }
  } catch (error) {
    console.error('Advanced geocoding error:', error);
    // Fallback to Nominatim
    return await geocodePuneAddressFallback(addr);
  }
}

// Fallback geocoding using Nominatim directly
async function geocodePuneAddressFallback(addr){
  if(!addr || addr.trim()==='') return null;
  const query = encodeURIComponent(addr.trim() + ', Pune, Maharashtra, India');
  // Bias to Pune bounding box first (minLon,minLat,maxLon,maxLat)
  const viewbox = '73.70,18.40,74.10,18.70';
  const url1 = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=0&countrycodes=in&bounded=1&viewbox=${viewbox}&q=${query}`;
  const url2 = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=0&countrycodes=in&q=${query}`;
  try{
    let res = await fetch(url1);
    let js = await res.json();
    if(!Array.isArray(js) || js.length===0){
      res = await fetch(url2);
      js = await res.json();
    }
    if(Array.isArray(js) && js.length>0){
      const {lat, lon} = js[0];
      return {lat: parseFloat(lat), lon: parseFloat(lon)};
    }
  }catch(e){
    // ignore and return null
  }
  return null;
}

// For each row: if address present, geocode and fill lat/lon (overwrite placeholders)
async function ensureLatLonFromAddress(){
  const rows = [...document.querySelectorAll('.order-row')];
  for(const r of rows){
    const get = (name)=> r.querySelector(`[data-name="${name}"]`);
    const sAddr = get('store_addr')?.value || '';
    const cAddr = get('cust_addr')?.value || '';
    const sLatEl = get('store_lat'); const sLonEl = get('store_lon');
    const cLatEl = get('cust_lat'); const cLonEl = get('cust_lon');
    if(sAddr){
      const res = await geocodePuneAddress(sAddr);
      if(res){ sLatEl.value = String(res.lat); sLonEl.value = String(res.lon); }
    }
    if(cAddr){
      const res = await geocodePuneAddress(cAddr);
      if(res){ cLatEl.value = String(res.lat); cLonEl.value = String(res.lon); }
    }
  }
}

// Geocode a specific row based on its address inputs
async function geocodeRow(rowEl){
  const get = (name)=> rowEl.querySelector(`[data-name="${name}"]`);
  const sAddr = get('store_addr')?.value || '';
  const cAddr = get('cust_addr')?.value || '';
  if(sAddr){
    const r = await geocodePuneAddress(sAddr);
    if(r){ get('store_lat').value = String(r.lat); get('store_lon').value = String(r.lon); }
  }
  if(cAddr){
    const r = await geocodePuneAddress(cAddr);
    if(r){ get('cust_lat').value = String(r.lat); get('cust_lon').value = String(r.lon); }
  }
}

// Small debounce helper to reduce API calls
function debounce(fn, delay){
  let t; return (...args)=>{ clearTimeout(t); t = setTimeout(()=>fn.apply(null,args), delay); };
}

// Build orders array from UI inputs
function readOrdersFromUI(){
  const rows = [...document.querySelectorAll('.order-row')];
  return rows.map(r=>{
    const get = (name)=> r.querySelector(`[data-name="${name}"]`).value;
    return {
      order_id: get('order_id'),
      store: {id:'s-'+get('order_id'), lat: parseFloat(get('store_lat')), lon: parseFloat(get('store_lon'))},
      customer: {id:'c-'+get('order_id'), lat: parseFloat(get('cust_lat')), lon: parseFloat(get('cust_lon'))},
      earliest: 0, latest: 86400
    };
  });
}

// Ensure all rows have numeric coordinates
function validateCoordinatesPresent(){
  const rows = [...document.querySelectorAll('.order-row')];
  for(const r of rows){
    const get = (name)=> r.querySelector(`[data-name="${name}"]`);
    const fields = ['store_lat','store_lon','cust_lat','cust_lon'];
    for(const f of fields){
      const v = parseFloat(get(f)?.value);
      if(!isFinite(v)) return false;
    }
  }
  return true;
}

// simple haversine (meters)
function haversine(a,b){
  const R = 6371000;
  const toRad = x => x*Math.PI/180;
  const dLat = toRad(b.lat-a.lat);
  const dLon = toRad(b.lon-a.lon);
  const lat1 = toRad(a.lat), lat2 = toRad(b.lat);
  const aa = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
  return 2*R*Math.asin(Math.sqrt(aa));
}

// DELIVERY OPTIMIZATION FUNCTION
function optimizeDeliverySequence(orders, numRiders) {
    console.log('Optimizing delivery sequence for', orders.length, 'orders with', numRiders, 'riders');
    
    // Sort orders by pickup location proximity to Pune center
    const sortedOrders = orders.sort((a, b) => {
        const distanceA = haversine(a.store, {lat: 18.5204, lon: 73.8567});
        const distanceB = haversine(b.store, {lat: 18.5204, lon: 73.8567});
        return distanceA - distanceB;
    });
    
    // Group nearby orders and optimize delivery sequence
    const optimizedOrders = sortedOrders.map(order => {
        // Calculate delivery distance for prioritization
        const deliveryDistance = haversine(order.store, order.customer);
        return {...order, deliveryDistance};
    }).sort((a, b) => a.deliveryDistance - b.deliveryDistance); // Shorter deliveries first
    
    console.log('Optimized orders:', optimizedOrders);
    return optimizedOrders;
}

// --- Plan route form submit to backend (ENHANCED) ---
// === IMMEDIATE FIX: Replace your form submit handler ===

el('#plan-form').onsubmit = async (e) => {
  e.preventDefault();
  const num_riders = parseInt(el('#num_riders').value) || 2;
  
  // Auto-fill coordinates from addresses
  await ensureLatLonFromAddress();
  
  if (!validateCoordinatesPresent()) {
      el('#plan-result').innerHTML = '<em>Please provide valid addresses or coordinates for all orders.</em>';
      return;
  }
  
  const orders = readOrdersFromUI();
  console.log('📦 Orders collected:', orders);
  
  // *** SKIP BACKEND - CREATE DETAILED ROUTES DIRECTLY ***
  try {
      el('#plan-result').innerHTML = '<em>🗺️ Creating detailed Google Maps style routes...</em>';
      
      // Clear the map first
      clearMap();
      
      // Call the detailed routing function DIRECTLY
      await renderDetailedStoreToCustomerRoutes(orders);
      
      el('#plan-result').innerHTML = '<em>✅ Detailed routes created successfully!</em>';
      
  } catch (e) {
      console.error('Detailed routing failed:', e);
      el('#plan-result').innerHTML = `<em>❌ Error: ${e.message}</em>`;
  }
};


// --- Route comparison functionality ---
el('#compare-routes').onclick = async (e)=>{
  e.preventDefault();
  const num_riders = parseInt(el('#num_riders').value)||2;
  // Try to auto-fill lat/lon from addresses before reading orders
  await ensureLatLonFromAddress();
  // Validate lat/lon presence to avoid 422
  if(!validateCoordinatesPresent()){
    el('#comparison-result').innerHTML = '<em>Please provide valid addresses or coordinates for all orders.</em>';
    return;
  }
  const orders = readOrdersFromUI();
  const body = {orders, num_riders};
  
  try{
    el('#comparison-result').innerHTML = '<em>Comparing optimized vs unoptimized routes...</em>';
    const res = await fetch(apiRoot + '/compare-routes', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body)
    });
    if(res.ok){
      const data = await res.json();
      window.lastComparisonData = data; // Store for toggling
      clearMap();
      displayComparisonResult(data);
      renderRouteComparison(data);
    } else {
      const err = await res.text();
      el('#comparison-result').innerHTML = `<em>Error: ${err}</em>`;
    }
  }catch(e){
    el('#comparison-result').innerHTML = `<em>Error: ${e.message}</em>`;
  }
};

// Train button, metrics (unchanged)
el('#train-btn').onclick = async ()=>{
  el('#train-log').innerText='Training...';
  try{
    const resp = await fetch(apiRoot + '/train', {method:'POST'});
    const data = await resp.json();
    el('#train-log').innerText = JSON.stringify(data);
    checkMetrics();
  }catch(e){
    el('#train-log').innerText = 'Train failed: '+e;
  }
}

async function checkMetrics(){
  try{
    const res = await fetch(apiRoot + '/metrics');
    const js = await res.json();
    el('#metrics').innerText = JSON.stringify(js, null, 2);
    el('#model-status').innerText = 'Model: ' + (js.csv_files && js.csv_files.length? 'data present' : 'no data');
  }catch(e){
    el('#metrics').innerText = 'No metrics';
  }
}

window.onload = ()=>{
  addOrder(); addOrder(); checkMetrics();
  initMap();
  initModeToggle();
};

// --- Leaflet map initialization ---
let map, markers = [], polylines = [], routeLayers = [];
function initMap(){
  // Center on Pune by default
  map = L.map('map').setView([18.5204,73.8567], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);
}

// Toggle to show/hide raw coordinates inputs
function initModeToggle(){
  const form = el('#plan-form');
  if(!form) return;
  const wrap = document.createElement('div');
  wrap.style.marginBottom = '8px';
  wrap.innerHTML = `
    <label style="display:inline-flex;align-items:center;gap:6px">
      <input id="toggle-coords" type="checkbox" /> Show coordinates
    </label>
  `;
  form.insertBefore(wrap, form.firstChild);
  const cb = wrap.querySelector('#toggle-coords');
  cb.addEventListener('change', ()=>{
    if(cb.checked){ document.body.classList.add('show-coords'); }
    else { document.body.classList.remove('show-coords'); }
    updateCoordsVisibility();
  });
  // initialize visibility
  updateCoordsVisibility();
}

// Imperative visibility toggle for cases where CSS may be cached or blocked
function updateCoordsVisibility(){
  const show = document.body.classList.contains('show-coords');
  const rows = [...document.querySelectorAll('.order-row')];
  rows.forEach(r=>{
    const setDisp = (name, visible)=>{
      const elx = r.querySelector(`[data-name="${name}"]`);
      if(elx) elx.style.display = visible? 'initial' : 'none';
    };
    setDisp('store_lat', show);
    setDisp('store_lon', show);
    setDisp('cust_lat', show);
    setDisp('cust_lon', show);
  });
}

// clear map
function clearMap(){
  markers.forEach(m=>map.removeLayer(m));
  polylines.forEach(p=>map.removeLayer(p));
  routeLayers.forEach(r=>map.removeLayer(r));
  markers = []; polylines = []; routeLayers = [];
  el('#legs').innerHTML = '';
  // Clear driver markers
  deliveryDrivers.forEach(driver => {
    if (driver.marker && map.hasLayer(driver.marker)) {
      map.removeLayer(driver.marker);
    }
  });
  deliveryDrivers.clear();
}

// helper: format secs -> HH:MM:SS
function formatTime(sec) {
  const minutes = Math.floor(sec / 60);
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

// colors
const COLORS = ['#2563eb','#ef4444','#10b981','#f59e0b','#8b5cf6','#06b6d4'];

// ===================================
// ENHANCED RENDER FUNCTION WITH REAL ROUTING
// ===================================

// ENHANCED Render the routes with REAL routing
// ===================================
// GOOGLE MAPS STYLE DETAILED RENDERING
// ===================================
// === NEW FUNCTION: Direct detailed routing ===
async function renderDetailedStoreToCustomerRoutes(orders) {
  console.log('🚀 Creating individual detailed routes for each order');
  
  if (!orders || orders.length === 0) {
      throw new Error('No orders provided');
  }
  
  // Create detailed route for each order individually
  for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      const color = COLORS[i % COLORS.length];
      
      console.log(`📦 Processing Order ${i + 1}: ${order.order_id}`);
      console.log(`   Store: ${order.store.lat}, ${order.store.lon}`);
      console.log(`   Customer: ${order.customer.lat}, ${order.customer.lon}`);
      
      // Create waypoints: Store → Customer
      const waypoints = [
          { lat: order.store.lat, lon: order.store.lon, type: 'pickup', id: order.store.id },
          { lat: order.customer.lat, lon: order.customer.lon, type: 'delivery', id: order.customer.id }
      ];
      
      try {
          console.log(`🗺️ Getting OSRM detailed route for ${order.order_id}...`);
          
          // Get the detailed route from OSRM
          const detailedRoute = await getOSRMRoute(waypoints);
          
          console.log(`✅ Got route with ${detailedRoute.geometry.length} GPS points`);
          console.log(`   Distance: ${(detailedRoute.distance/1000).toFixed(2)} km`);
          console.log(`   Duration: ${Math.round(detailedRoute.duration/60)} minutes`);
          
          // Draw the detailed route on the map
          if (detailedRoute.geometry && detailedRoute.geometry.length > 1) {
              const routeLine = L.polyline(detailedRoute.geometry, {
                  color: color,
                  weight: 6,
                  opacity: 0.8,
                  className: `detailed-route-${i}`
              }).addTo(map);
              
              routeLayers.push(routeLine);
              
              // Add popup with route details
              routeLine.bindPopup(`
                  <div style="font-size: 12px; min-width: 200px;">
                      <strong>📦 ${order.order_id.toUpperCase()}</strong><br>
                      <strong>🗺️ Detailed Navigation Route</strong><br>
                      <strong>📏 Distance:</strong> ${(detailedRoute.distance/1000).toFixed(2)} km<br>
                      <strong>⏱️ Duration:</strong> ${Math.round(detailedRoute.duration/60)} minutes<br>
                      <strong>🎯 GPS Points:</strong> ${detailedRoute.geometry.length} points<br>
                      <strong>🛣️ Route:</strong> Store → Customer
                  </div>
              `);
          }
          
          // Add enhanced markers
          
          // Store marker (Pickup) - Green
          const storeMarker = L.marker([order.store.lat, order.store.lon], {
              icon: L.divIcon({
                  html: `
                      <div style="
                          background: #10b981; 
                          color: white; 
                          border-radius: 50%; 
                          width: 32px; 
                          height: 32px; 
                          display: flex; 
                          align-items: center; 
                          justify-content: center; 
                          font-size: 16px; 
                          font-weight: bold; 
                          border: 4px solid white; 
                          box-shadow: 0 2px 8px rgba(0,0,0,0.4);
                      ">📦</div>
                      <div style="
                          position: absolute; 
                          top: -30px; 
                          left: 50%; 
                          transform: translateX(-50%); 
                          background: rgba(16, 185, 129, 0.9); 
                          color: white; 
                          padding: 4px 8px; 
                          border-radius: 4px; 
                          font-size: 10px; 
                          font-weight: bold;
                          white-space: nowrap;
                      ">PICKUP - ${order.order_id}</div>
                  `,
                  iconSize: [32, 32]
              })
          }).addTo(map);
          
          storeMarker.bindPopup(`
              <div style="font-size: 12px;">
                  <strong>📦 PICKUP LOCATION</strong><br>
                  <strong>Order:</strong> ${order.order_id}<br>
                  <strong>Store ID:</strong> ${order.store.id}<br>
                  <strong>Coordinates:</strong> ${order.store.lat.toFixed(6)}, ${order.store.lon.toFixed(6)}<br>
                  <strong>🎯 Action:</strong> Pick up package from store
              </div>
          `);
          
          markers.push(storeMarker);
          
          // Customer marker (Delivery) - Orange
          const customerMarker = L.marker([order.customer.lat, order.customer.lon], {
              icon: L.divIcon({
                  html: `
                      <div style="
                          background: #f59e0b; 
                          color: white; 
                          border-radius: 50%; 
                          width: 32px; 
                          height: 32px; 
                          display: flex; 
                          align-items: center; 
                          justify-content: center; 
                          font-size: 16px; 
                          font-weight: bold; 
                          border: 4px solid white; 
                          box-shadow: 0 2px 8px rgba(0,0,0,0.4);
                      ">🏠</div>
                      <div style="
                          position: absolute; 
                          top: -30px; 
                          left: 50%; 
                          transform: translateX(-50%); 
                          background: rgba(245, 158, 11, 0.9); 
                          color: white; 
                          padding: 4px 8px; 
                          border-radius: 4px; 
                          font-size: 10px; 
                          font-weight: bold;
                          white-space: nowrap;
                      ">DELIVERY - ${order.order_id}</div>
                  `,
                  iconSize: [32, 32]
              })
          }).addTo(map);
          
          customerMarker.bindPopup(`
              <div style="font-size: 12px;">
                  <strong>🏠 DELIVERY LOCATION</strong><br>
                  <strong>Order:</strong> ${order.order_id}<br>
                  <strong>Customer ID:</strong> ${order.customer.id}<br>
                  <strong>Coordinates:</strong> ${order.customer.lat.toFixed(6)}, ${order.customer.lon.toFixed(6)}<br>
                  <strong>🎯 Action:</strong> Deliver package to customer
              </div>
          `);
          
          markers.push(customerMarker);
          
      } catch (error) {
          console.error(`❌ Failed to get detailed route for ${order.order_id}:`, error);
          
          // Fallback to straight line if OSRM fails
          const straightLine = L.polyline([
              [order.store.lat, order.store.lon],
              [order.customer.lat, order.customer.lon]
          ], {
              color: color,
              weight: 4,
              opacity: 0.6,
              dashArray: '10, 5'
          }).addTo(map);
          
          routeLayers.push(straightLine);
          
          straightLine.bindPopup(`
              <div style="font-size: 12px;">
                  <strong>📦 ${order.order_id.toUpperCase()}</strong><br>
                  <strong>⚠️ Fallback Route (Direct Line)</strong><br>
                  <strong>📏 Distance:</strong> ${(haversine(order.store, order.customer)/1000).toFixed(2)} km (estimated)<br>
                  <strong>❌ Error:</strong> Could not get detailed route
              </div>
          `);
      }
      
      // Small delay to avoid OSRM rate limiting
      await new Promise(resolve => setTimeout(resolve, 300));
  }
  
  // Fit map to show all routes and markers
  if (routeLayers.length > 0 || markers.length > 0) {
      const group = new L.featureGroup([...routeLayers, ...markers]);
      map.fitBounds(group.getBounds().pad(0.05));
  }
  
  console.log('✅ All detailed routes created successfully');
}

async function renderOnMapEnhanced(planData, orders = []) {
  console.log('🚀 Enhanced Google Maps Style rendering started');
  console.log('planData:', planData);
  console.log('orders:', orders);
  
  clearMap();
  
  // Build location map
  const locMap = {};
  const nameMap = {};
  
  if (Array.isArray(orders) && orders.length > 0) {
      orders.forEach(o => {
          locMap[o.store.id] = {id: o.store.id, lat: o.store.lat, lon: o.store.lon};
          locMap[o.customer.id] = {id: o.customer.id, lat: o.customer.lat, lon: o.customer.lon};
          
          // Get address names from UI
          const orderCard = document.querySelector(`input[value="${o.order_id}"]`)?.closest('.order-row');
          if (orderCard) {
              const storeAddr = orderCard.querySelector('[data-name="store_addr"]')?.value;
              const custAddr = orderCard.querySelector('[data-name="cust_addr"]')?.value;
              nameMap[o.store.id] = storeAddr || o.store.id;
              nameMap[o.customer.id] = custAddr || o.customer.id;
          }
      });
      
      // CREATE INDIVIDUAL DETAILED ROUTES FOR EACH ORDER
      console.log('🗺️ Creating individual detailed routes...');
      const detailedRouteSegments = await createDetailedDeliveryRoute(orders);
      
      // RENDER EACH DETAILED ROUTE SEGMENT
      detailedRouteSegments.forEach((segment, index) => {
          console.log(`🎨 Rendering route segment ${index + 1}:`, segment.order_id);
          
          if (segment.geometry && segment.geometry.length > 1) {
              // Draw ultra-detailed route
              const routeLine = L.polyline(segment.geometry, {
                  color: segment.color,
                  weight: 5,
                  opacity: 0.8,
                  className: `detailed-route-${index}`
              }).addTo(map);
              
              routeLayers.push(routeLine);
              
              // Enhanced popup with detailed info
              routeLine.bindPopup(`
                  <div style="font-size: 12px; min-width: 250px;">
                      <strong>📦 ${segment.order_id.toUpperCase()}</strong><br>
                      <strong>📍 Route:</strong> Store → Customer<br>
                      <strong>📏 Distance:</strong> ${(segment.distance/1000).toFixed(2)} km<br>
                      <strong>⏱️ Duration:</strong> ${Math.round(segment.duration/60)} minutes<br>
                      <strong>🗺️ Detail:</strong> ${segment.geometry.length} GPS points<br>
                      <strong>🎯 Type:</strong> ${segment.route_type.includes('fallback') ? 'Fallback Route' : 'OSRM Detailed Route'}
                  </div>
              `);
              
              console.log(`✅ Drew detailed route with ${segment.geometry.length} points`);
          }
      });
      
      // ADD ENHANCED MARKERS FOR STORES AND CUSTOMERS
      orders.forEach((order, orderIndex) => {
          const color = COLORS[orderIndex % COLORS.length];
          
          // Store marker (Pickup)
          const storeMarker = L.marker([order.store.lat, order.store.lon], {
              icon: L.divIcon({
                  html: `
                      <div style="
                          background: ${color}; 
                          color: white; 
                          border-radius: 50%; 
                          width: 30px; 
                          height: 30px; 
                          display: flex; 
                          align-items: center; 
                          justify-content: center; 
                          font-size: 14px; 
                          font-weight: bold; 
                          border: 3px solid white; 
                          box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                          position: relative;
                      ">📦</div>
                      <div style="
                          position: absolute; 
                          top: -25px; 
                          left: 50%; 
                          transform: translateX(-50%); 
                          background: rgba(0,0,0,0.8); 
                          color: white; 
                          padding: 2px 8px; 
                          border-radius: 12px; 
                          font-size: 10px; 
                          white-space: nowrap;
                      ">PICKUP</div>
                  `,
                  iconSize: [30, 30],
                  className: 'store-marker'
              })
          }).addTo(map);
          
          storeMarker.bindPopup(`
              <div style="font-size: 12px;">
                  <strong>📦 PICKUP LOCATION</strong><br>
                  <strong>Order:</strong> ${order.order_id}<br>
                  <strong>Store:</strong> ${nameMap[order.store.id] || order.store.id}<br>
                  <strong>Coordinates:</strong> ${order.store.lat.toFixed(6)}, ${order.store.lon.toFixed(6)}<br>
                  <strong>Action:</strong> Pick up package
              </div>
          `);
          
          markers.push(storeMarker);
          
          // Customer marker (Delivery)
          const customerMarker = L.marker([order.customer.lat, order.customer.lon], {
              icon: L.divIcon({
                  html: `
                      <div style="
                          background: ${color}; 
                          color: white; 
                          border-radius: 50%; 
                          width: 30px; 
                          height: 30px; 
                          display: flex; 
                          align-items: center; 
                          justify-content: center; 
                          font-size: 14px; 
                          font-weight: bold; 
                          border: 3px solid white; 
                          box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                          position: relative;
                      ">🏠</div>
                      <div style="
                          position: absolute; 
                          top: -25px; 
                          left: 50%; 
                          transform: translateX(-50%); 
                          background: rgba(0,0,0,0.8); 
                          color: white; 
                          padding: 2px 8px; 
                          border-radius: 12px; 
                          font-size: 10px; 
                          white-space: nowrap;
                      ">DELIVERY</div>
                  `,
                  iconSize: [30, 30],
                  className: 'customer-marker'
              })
          }).addTo(map);
          
          customerMarker.bindPopup(`
              <div style="font-size: 12px;">
                  <strong>🏠 DELIVERY LOCATION</strong><br>
                  <strong>Order:</strong> ${order.order_id}<br>
                  <strong>Customer:</strong> ${nameMap[order.customer.id] || order.customer.id}<br>
                  <strong>Coordinates:</strong> ${order.customer.lat.toFixed(6)}, ${order.customer.lon.toFixed(6)}<br>
                  <strong>Action:</strong> Deliver package to customer
              </div>
          `);
          
          markers.push(customerMarker);
      });
      
      // Fit map to show all routes and markers
      if (routeLayers.length > 0 || markers.length > 0) {
          const group = new L.featureGroup([...routeLayers, ...markers]);
          map.fitBounds(group.getBounds().pad(0.05));
      }
      
      console.log('✅ Google Maps style detailed rendering completed');
      
      // Add summary info
      displayDetailedRouteSummary(detailedRouteSegments);
      
  } else {
      console.warn('No orders provided or invalid order data');
      // Fallback to original rendering if no orders
      return renderOnMapOriginal(planData, orders);
  }
}

// Add route summary display
function displayDetailedRouteSummary(routeSegments) {
  const summaryContainer = document.getElementById('route-summary') || (() => {
      const div = document.createElement('div');
      div.id = 'route-summary';
      div.style.cssText = `
          position: fixed;
          top: 20px;
          left: 20px;
          background: white;
          padding: 16px;
          border-radius: 8px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
          max-width: 300px;
          font-size: 12px;
          z-index: 1000;
      `;
      document.body.appendChild(div);
      return div;
  })();
  
  let totalDistance = 0;
  let totalDuration = 0;
  
  const summaryHtml = routeSegments.map((segment, index) => {
      totalDistance += segment.distance || 0;
      totalDuration += segment.duration || 0;
      
      return `
          <div style="margin-bottom: 8px; padding: 8px; background: #f8f9fa; border-radius: 4px; border-left: 4px solid ${segment.color};">
              <strong>${segment.order_id}</strong><br>
              📏 ${(segment.distance/1000).toFixed(2)} km<br>
              ⏱️ ${Math.round(segment.duration/60)} min<br>
              🗺️ ${segment.geometry.length} GPS points
          </div>
      `;
  }).join('');
  
  summaryContainer.innerHTML = `
      <h4 style="margin: 0 0 12px 0; color: #374151;">
          🗺️ Detailed Route Summary (${routeSegments.length} routes)
      </h4>
      ${summaryHtml}
      <div style="margin-top: 12px; padding: 8px; background: #e3f2fd; border-radius: 4px;">
          <strong>Total Distance:</strong> ${(totalDistance/1000).toFixed(2)} km<br>
          <strong>Total Duration:</strong> ${Math.round(totalDuration/60)} min
      </div>
      <button onclick="document.getElementById('route-summary').remove()" style="
          width: 100%; 
          margin-top: 8px; 
          background: #dc3545; 
          color: white; 
          border: none; 
          padding: 6px; 
          border-radius: 4px; 
          cursor: pointer;
      ">❌ Close</button>
  `;
}


// Fallback to original renderOnMap if enhanced fails
async function renderOnMap(planData, orders = []) {
    try {
        await renderOnMapEnhanced(planData, orders);
    } catch (error) {
        console.error('Enhanced rendering failed, falling back:', error);
        // Original renderOnMap logic here as fallback
        renderOnMapOriginal(planData, orders);
    }
}

// =================================== 
// DRIVER TRACKING SYSTEM
// ===================================

function initializeDriverForRoute(routeIndex, stops, waypoints) {
    const driver = {
        id: `rider_${routeIndex + 1}`,
        name: `Driver ${routeIndex + 1}`,
        currentPosition: {lat: stops[0].lat, lon: stops[0].lon},
        stops: stops,
        waypoints: waypoints,
        currentStopIndex: 0,
        status: 'ready',
        marker: null
    };
    
    deliveryDrivers.set(driver.id, driver);
    addDriverMarker(driver);
    console.log(`✅ Initialized ${driver.name} with ${stops.length} stops`);
}

function addDriverMarker(driver) {
    if (driver.marker) {
        map.removeLayer(driver.marker);
    }
    
    const driverIcon = L.divIcon({
        html: `
            <div style="position: relative;">
                <div style="
                    background: #3b82f6; 
                    color: white; 
                    border-radius: 50%; 
                    width: 24px; 
                    height: 24px; 
                    display: flex; 
                    align-items: center; 
                    justify-content: center; 
                    font-size: 10px; 
                    border: 3px solid white; 
                    box-shadow: 0 0 12px rgba(59, 130, 246, 0.6);
                ">🚗</div>
                <div style="
                    position: absolute; 
                    top: -20px; 
                    left: 50%; 
                    transform: translateX(-50%); 
                    background: rgba(59, 130, 246, 0.9); 
                    color: white; 
                    padding: 2px 6px; 
                    border-radius: 12px; 
                    font-size: 8px; 
                    white-space: nowrap;
                ">${driver.name}</div>
            </div>
        `,
        iconSize: [24, 24]
    });
    
    const marker = L.marker([driver.currentPosition.lat, driver.currentPosition.lon], { 
        icon: driverIcon,
        zIndexOffset: 2000
    }).addTo(map);
    
    marker.bindPopup(`
        <div style="font-size: 12px;">
            <strong>🚗 ${driver.name}</strong><br>
            <strong>Status:</strong> ${driver.status.toUpperCase()}<br>
            <strong>Stop:</strong> ${driver.currentStopIndex + 1} of ${driver.stops.length}
        </div>
    `);
    
    driver.marker = marker;
}

function addDriverTrackingPanel() {
    // Remove existing panel
    const existingPanel = document.getElementById('driver-tracking-panel');
    if (existingPanel) {
        existingPanel.remove();
    }
    
    const panel = document.createElement('div');
    panel.id = 'driver-tracking-panel';
    panel.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: white;
        padding: 16px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        max-width: 300px;
        font-size: 12px;
        z-index: 1000;
    `;
    
    panel.innerHTML = `
        <h4 style="margin: 0 0 12px 0; color: #374151;">
            🚗 Driver Tracking (${deliveryDrivers.size} drivers)
        </h4>
        <div id="drivers-list"></div>
        <button onclick="simulateAllDrivers()" style="
            width: 100%; 
            margin-top: 12px; 
            background: #3b82f6; 
            color: white; 
            border: none; 
            padding: 8px 12px; 
            border-radius: 4px; 
            cursor: pointer;
        ">🎮 Simulate Movement</button>
    `;
    
    document.body.appendChild(panel);
    updateDriverPanel();
}

function updateDriverPanel() {
    const driversList = document.getElementById('drivers-list');
    if (!driversList) return;
    
    if (deliveryDrivers.size === 0) {
        driversList.innerHTML = '<div style="text-align: center; color: #6b7280;">No active drivers</div>';
        return;
    }
    
    let html = '';
    deliveryDrivers.forEach((driver) => {
        const progress = ((driver.currentStopIndex / driver.stops.length) * 100).toFixed(0);
        const statusColors = {
            'ready': '#6b7280',
            'en_route': '#3b82f6',
            'delivering': '#f59e0b',
            'completed': '#10b981'
        };
        
        html += `
            <div style="border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px; margin-bottom: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <strong>${driver.name}</strong>
                    <span style="background: ${statusColors[driver.status]}; color: white; padding: 2px 6px; border-radius: 10px; font-size: 9px;">
                        ${driver.status.toUpperCase()}
                    </span>
                </div>
                <div style="background: #e5e7eb; border-radius: 8px; height: 6px; margin-bottom: 4px;">
                    <div style="background: ${statusColors[driver.status]}; height: 100%; border-radius: 8px; width: ${progress}%;"></div>
                </div>
                <div style="font-size: 10px; color: #6b7280;">
                    Stop ${driver.currentStopIndex + 1}/${driver.stops.length} • ${progress}% complete
                </div>
            </div>
        `;
    });
    
    driversList.innerHTML = html;
}

// Global function for simulation button
window.simulateAllDrivers = function() {
    if (deliveryDrivers.size === 0) {
        alert('No drivers to simulate. Plan routes first.');
        return;
    }
    
    console.log(`🎮 Starting simulation for ${deliveryDrivers.size} drivers`);
    
    deliveryDrivers.forEach((driver) => {
        simulateDriverMovement(driver);
    });
}

function simulateDriverMovement(driver) {
    if (driver.status === 'completed' || driver.currentStopIndex >= driver.stops.length) {
        return;
    }
    
    const currentStop = driver.stops[driver.currentStopIndex];
    const targetPos = {lat: currentStop.lat, lon: currentStop.lon};
    const currentPos = driver.currentPosition;
    
    // Animate movement to next stop
    const steps = 10;
    const latStep = (targetPos.lat - currentPos.lat) / steps;
    const lonStep = (targetPos.lon - currentPos.lon) / steps;
    
    driver.status = 'en_route';
    updateDriverPanel();
    
    let step = 0;
    const moveInterval = setInterval(() => {
        step++;
        
        driver.currentPosition = {
            lat: currentPos.lat + (latStep * step),
            lon: currentPos.lon + (lonStep * step)
        };
        
        if (driver.marker) {
            driver.marker.setLatLng([driver.currentPosition.lat, driver.currentPosition.lon]);
        }
        
        if (step >= steps) {
            clearInterval(moveInterval);
            
            // Arrived at stop
            driver.status = 'delivering';
            updateDriverPanel();
            
            // Simulate delivery time
            setTimeout(() => {
                driver.currentStopIndex++;
                
                if (driver.currentStopIndex >= driver.stops.length) {
                    driver.status = 'completed';
                    console.log(`🎉 ${driver.name} completed all deliveries!`);
                } else {
                    driver.status = 'ready';
                    // Continue to next stop
                    setTimeout(() => simulateDriverMovement(driver), 2000);
                }
                
                updateDriverPanel();
            }, 3000);
        }
    }, 200);
}

// Rest of the original functions (unchanged)
function generateCoordinatesForIds(ids, depot){
  const out = [];
  const n = ids.length;
  const baseLat = depot.lat, baseLon = depot.lon;
  const radius = 0.01 + Math.min(0.04, 0.01 * Math.ceil(n/6));
  ids.forEach((id,i)=>{
    const angle = (i / n) * Math.PI * 2;
    const lat = baseLat + Math.sin(angle)*radius;
    const lon = baseLon + Math.cos(angle)*radius;
    out.push({id, lat, lon});
  });
  return out;
}

function showAssignments(planData, isNodeIndex, builtLocs=[], nameMap={}){
  let host = document.getElementById('assignments');
  if(!host){
    host = document.createElement('div');
    host.id = 'assignments';
    host.className = 'card';
    const planResult = el('#plan-result');
    if(planResult && planResult.parentElement){
      planResult.parentElement.insertBefore(host, planResult.nextSibling);
    } else {
      document.body.appendChild(host);
    }
  }
  const COLORS = ['#2563eb','#ef4444','#10b981','#f59e0b','#8b5cf6','#06b6d4'];
  let html = '<h3>Assignments</h3>';
  for(let r=0; r<planData.routes.length; r++){
    const route = planData.routes[r];
    const color = COLORS[r % COLORS.length];
    const labels = [];
    for(const step of route){
      let id;
      if(isNodeIndex){
        const idx = step.node_index;
        const loc = (builtLocs[idx]) ? builtLocs[idx] : {id:`node${idx}`};
        id = loc.id;
      } else {
        id = step.loc_id;
      }
      labels.push((nameMap[id] || id));
    }
    html += `<div style="border-left:4px solid ${color};padding-left:8px;margin:6px 0">
               <b>Rider ${r+1}</b>: ${labels.join(' → ')}
             </div>`;
  }
  host.innerHTML = html;
}

async function showLegDetails(planData, locMap, isNodeIndex, builtLocs=[], nameMap={}){
  el('#legs').innerHTML = '<h3>Legs details (predicted vs baseline)</h3>';
  // iterate each route and each leg
  for(let r=0; r<planData.routes.length; r++){
    const route = planData.routes[r];
    let prevLoc = null;
    for(let stepI=0; stepI<route.length; stepI++){
      const step = route[stepI];
      let locId, arrival, legDur;
      if(isNodeIndex){
        const idx = step.node_index;
        const loc = (builtLocs[idx]) ? builtLocs[idx] : {id:`node${idx}`, lat:19.076 + 0.01*idx, lon:72.8777 + 0.01*idx};
        locId = loc.id; arrival = step.time || 0; legDur = step.leg_duration_sec ?? null;
      } else {
        locId = step.loc_id; arrival = step.arrival_time_sec ?? 0; legDur = step.leg_duration_sec ?? null;
      }
      const loc = locMap[locId];
      if(prevLoc && loc){
        const origin = {lat: prevLoc.lat, lon: prevLoc.lon};
        const dest = {lat: loc.lat, lon: loc.lon};
        const dist = haversine(origin, dest);
        const baseline_sec = Math.round(dist / 7.0);
        // call predictor
        let pred_sec = null;
        try{
          const resp = await fetch(apiRoot + '/predict-travel-time', {
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({ origin, dest })
          });
          const j = await resp.json();
          pred_sec = Math.round(j.seconds);
        }catch(e){
          pred_sec = baseline_sec;
        }
        const delay = pred_sec - baseline_sec;
        // build UI row
        const row = document.createElement('div'); row.className='leg';
        const fromLabel = nameMap[prevLoc.id] || prevLoc.id;
        const toLabel = nameMap[locId] || locId;
        row.innerHTML = `<b>Route ${r+1}</b> — ${fromLabel} → ${toLabel} <br/>
                         Distance: ${(dist/1000).toFixed(3)} km<br/>
                         Baseline (no-traffic): ${baseline_sec}s (${Math.round(baseline_sec/60)} min) <br/>
                         Predicted: ${pred_sec}s (${Math.round(pred_sec/60)} min) <br/>
                         Traffic delay: ${delay}s`;
        el('#legs').appendChild(row);
      }
      // advance prev
      prevLoc = locMap[locId];
    }
  }
}

// load JSON from textarea or file
el('#load-json').onclick = ()=>{
  const txt = el('#routes-json').value;
  if(!txt || txt.trim()===''){ alert('Paste the JSON into the textarea above then click Load JSON'); return; }
  try{
    const parsed = JSON.parse(txt);
    renderOnMapEnhanced(parsed, readOrdersFromUI());
    el('#plan-result').innerHTML = `<pre>${JSON.stringify(parsed, null, 2)}</pre>`;
  }catch(e){
    alert('Invalid JSON: '+e);
  }
};

el('#clear-map').onclick = ()=>{ clearMap(); el('#plan-result').innerHTML=''; el('#legs').innerHTML=''; };

// Original renderOnMap as fallback
function renderOnMapOriginal(planData, orders=[]) {
  // Original straight-line rendering logic as fallback
  clearMap();
  // ... rest of original logic
}


// Add this function to test specific coordinates
async function testOSRMDirectly() {
  console.log('🧪 Testing OSRM with real Pune coordinates...');
  
  const testWaypoints = [
      { lat: 18.5592, lon: 73.7797 }, // Baner
      { lat: 18.5033, lon: 73.8077 }  // Kothrud
  ];
  
  try {
      const route = await getOSRMRoute(testWaypoints);
      console.log('🎉 Test SUCCESS! Got route with', route.geometry.length, 'points');
      
      // Draw test route on map
      if (map && route.geometry.length > 1) {
          const testLine = L.polyline(route.geometry, {
              color: 'red',
              weight: 8,
              opacity: 1.0
          }).addTo(map);
          
          map.fitBounds(testLine.getBounds());
          console.log('🗺️ Test route drawn on map in RED');
      }
      
  } catch (error) {
      console.error('🚨 Test FAILED:', error);
  }
}

// Call this function from browser console:
// testOSRMDirectly();
