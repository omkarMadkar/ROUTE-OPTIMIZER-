/* app_map.js
   Updated frontend logic:
   - can load backend response from /plan-route (current UI behavior)
   - or accept pasted JSON (your sample) and render on the map
   - supports route highlighting, toggling, and per-leg baseline vs predicted time
*/

const apiRoot = ''; // leave blank to call same origin

function el(q){ return document.querySelector(q); }

// --- Orders UI helpers (keeps your original order inputs) ---
function createOrderRow(idx){
  const div = document.createElement('div'); div.className='order-row';
  div.innerHTML = `
    <input placeholder="order id" data-name="order_id" value="o${idx+1}"/>
    <input placeholder="store lat" data-name="store_lat" value="19.076"/>
    <input placeholder="store lon" data-name="store_lon" value="72.8777"/>
    <input placeholder="cust lat" data-name="cust_lat" value="${19.08 + idx*0.01}"/>
    <input placeholder="cust lon" data-name="cust_lon" value="${72.88 + idx*0.01}"/>
    <button data-action="remove">Remove</button>
  `;
  div.querySelector('[data-action="remove"]').onclick = ()=>div.remove();
  return div;
}

function addOrder(){
  const container = el('#orders-container');
  const idx = container.children.length;
  container.appendChild(createOrderRow(idx));
}

el('#add-order').onclick = addOrder;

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

// --- Plan route form submit to backend (existing behavior) ---
el('#plan-form').onsubmit = async (e)=>{
  e.preventDefault();
  const num_riders = parseInt(el('#num_riders').value)||2;
  const orders = readOrdersFromUI();
  const body = {orders, num_riders};
  el('#plan-result').innerHTML = '<em>Planning...</em>';
  try{
    const resp = await fetch(apiRoot + '/plan-route', {method:'POST',headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
    const data = await resp.json();
    el('#plan-result').innerHTML = `<pre>${JSON.stringify(data, null, 2)}</pre>`;
    renderOnMap(data, orders);
  }catch(err){
    el('#plan-result').innerText = 'Plan failed: '+err;
  }
}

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
};

// --- Leaflet map initialization ---
let map, markers = [], polylines = [], routeLayers = [];
function initMap(){
  map = L.map('map').setView([19.076,72.8777], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);
}

// clear
function clearMap(){
  markers.forEach(m=>map.removeLayer(m));
  polylines.forEach(p=>map.removeLayer(p));
  routeLayers.forEach(r=>map.removeLayer(r));
  markers = []; polylines = []; routeLayers = [];
  el('#legs').innerHTML = '';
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

// helper: format secs -> HH:MM:SS
function formatTime(sec) {
  const minutes = Math.floor(sec / 60);
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

// colors
const COLORS = ['#2563eb','#ef4444','#10b981','#f59e0b','#8b5cf6','#06b6d4'];

// Render the routes (main function)
// planData: backend response or direct JSON like user provided
// orders: array of orders from UI (optional) to resolve lat/lon
async function renderOnMap(planData, orders=[]){
  clearMap();

  // Build a map: loc_id -> {lat, lon, id}
  const locMap = {}; // loc_id => {lat, lon, id}
  // 1) if orders provided, map s-..., c-... ids
  if(Array.isArray(orders)){
    // depot is first order store by default
    const depot = orders.length>0 ? orders[0].store : {id:'depot', lat:19.076, lon:72.8777};
    locMap['depot'] = {id:'depot', lat: depot.lat, lon: depot.lon};
    orders.forEach(o=>{
      locMap[o.store.id] = {id:o.store.id, lat:o.store.lat, lon:o.store.lon};
      locMap[o.customer.id] = {id:o.customer.id, lat:o.customer.lat, lon:o.customer.lon};
    });
  }

  // 2) If planData contains node_index and travel locations derived from frontend earlier, the previous code used locs array.
  // We'll try to detect both shapes:
  // - Shape A (from your earlier /plan-route wrapper): planData.travel_time_matrix_sample + routes where each step has node_index
  // - Shape B (user JSON): route steps have loc_id and no node_index
  const isNodeIndex = planData.routes && planData.routes.length>0 && planData.routes[0].some(s=> s.hasOwnProperty('node_index'));

  let builtLocs = []; // array of loc objects used when node_index is present (index -> loc)
  if(isNodeIndex){
    // If node_index used, we must have previously built locs in frontend before calling the backend.
    // Try to rebuild similar locs array from orders:
    if(orders && orders.length>0){
      const depot = orders[0].store;
      builtLocs.push({id:'depot', lat:depot.lat, lon:depot.lon});
      orders.forEach(o=>{
        builtLocs.push({id:o.store.id, lat:o.store.lat, lon:o.store.lon});
        builtLocs.push({id:o.customer.id, lat:o.customer.lat, lon:o.customer.lon});
      });
    }else{
      // fallback: create synthetic locations
      builtLocs = createSyntheticLocsFromPlan(planData);
    }
  }

  // If planData.routes use loc_id directly, collect unique ids and ensure locMap entries or synthetic coords
  if(!isNodeIndex){
    const allIds = new Set();
    planData.routes.forEach(route=> route.forEach(step=> allIds.add(step.loc_id)));
    // Ensure depot exists
    if(!locMap['depot']) locMap['depot'] = {id:'depot', lat:19.076, lon:72.8777};
    // For each loc_id, if locMap lacks coords, assign synthetic coords around depot
    const depotCoord = locMap['depot'];
    const ids = Array.from(allIds).filter(id=> id !== 'depot');
    const placed = generateCoordinatesForIds(ids, depotCoord);
    placed.forEach(p => locMap[p.id] = {id:p.id, lat:p.lat, lon:p.lon});
  }

  // Now render each route
  for(let r=0; r < planData.routes.length; r++){
    const route = planData.routes[r];
    const color = COLORS[r % COLORS.length];
    const coords = [];
    const layerGroup = L.layerGroup().addTo(map);
    routeLayers.push(layerGroup);

    // Build a sidebar card
    const card = document.createElement('div');
    card.className = 'card route-card';
    card.style.borderLeft = `4px solid ${color}`;
    card.innerHTML = `<h3>Rider ${r+1}</h3>`;
    const list = document.createElement('div');

    // iterate steps
    let prevLocId = null;
    for(let stepI=0; stepI<route.length; stepI++){
      const step = route[stepI];
      // Resolve loc id and coords
      let locId, arrival, legDur;
      if(isNodeIndex){
        const idx = step.node_index;
        const loc = (builtLocs[idx]) ? builtLocs[idx] : {id: `node${idx}`, lat:19.076 + 0.01*idx, lon:72.8777 + 0.01*idx};
        locId = loc.id || `node${idx}`;
        arrival = step.time || step.arrival_time_sec || 0;
        legDur = step.leg_duration_sec ?? null;
        // ensure locMap contains it
        if(!locMap[locId]) locMap[locId] = {id:locId, lat:loc.lat, lon:loc.lon};
      } else {
        locId = step.loc_id;
        arrival = step.arrival_time_sec ?? 0;
        legDur = step.leg_duration_sec ?? null;
      }

      const loc = locMap[locId];
      const latlng = [loc.lat, loc.lon];
      coords.push(latlng);

      // Create marker & popup
      const marker = L.circleMarker(latlng, {radius:7, color, fillColor:color, fillOpacity:0.9}).addTo(layerGroup);
      marker.bindPopup(`<b>${locId}</b><br/>Arrival: ${formatTime(arrival)}<br/>Leg: ${legDur==null? '-': Math.round(legDur/60)+' min'}`);

      // Sidebar step
      const stepDiv = document.createElement('div');
      stepDiv.className = 'route-step';
      stepDiv.innerHTML = `<b>${locId}</b> — arrival ${formatTime(arrival)} — leg ${legDur==null? '-' : Math.round(legDur/60)+' min'}`;
      list.appendChild(stepDiv);

      // Hover linking: open popup & highlight polyline later
      stepDiv.addEventListener('mouseover', ()=> marker.openPopup());
      stepDiv.addEventListener('mouseout', ()=> marker.closePopup());

      // For predicted vs baseline we will compute below (async)
      // store previous for baseline calc
      prevLocId = locId;
    }

    // Draw polyline connecting coords
    const poly = L.polyline(coords, {color, weight:4, opacity:0.8}).addTo(layerGroup);
    polylines.push(poly);

    // Append list and attach to sidebar
    card.appendChild(list);
    el('#routes-panel')?.appendChild(card);
  }

  // Fit map to markers if any
  const allMarkers = [];
  for(const k in locMap) allMarkers.push([locMap[k].lat, locMap[k].lon]);
  if(allMarkers.length) map.fitBounds(allMarkers, {padding:[40,40]});

  // Now compute per-leg predicted times & baseline delays for visible routes and display in #legs
  await showLegDetails(planData, locMap, isNodeIndex, builtLocs);
}

// --- create synthetic locs for node_index fallback
function createSyntheticLocsFromPlan(planData){
  // produce n synthetic locations arranged near center
  const n = (planData.travel_time_matrix_sample && planData.travel_time_matrix_sample.length) ? planData.travel_time_matrix_sample.length : 8;
  const baseLat = 19.076, baseLon = 72.8777;
  const arr = [];
  for(let i=0;i<n;i++){
    const angle = (i / n) * Math.PI * 2;
    const r = 0.01 + (0.005 * (i%3));
    arr.push({id:`node${i}`, lat: baseLat + Math.sin(angle)*r, lon: baseLon + Math.cos(angle)*r});
  }
  return arr;
}

// --- distributes ids in a radial pattern around depot
function generateCoordinatesForIds(ids, depot){
  const out = [];
  const n = ids.length;
  const baseLat = depot.lat, baseLon = depot.lon;
  const radius = 0.01 + Math.min(0.04, 0.01 * Math.ceil(n/6)); // radius depends on count
  ids.forEach((id,i)=>{
    const angle = (i / n) * Math.PI * 2;
    const lat = baseLat + Math.sin(angle)*radius;
    const lon = baseLon + Math.cos(angle)*radius;
    out.push({id, lat, lon});
  });
  return out;
}

// compute baseline speed and compare with predictor
async function showLegDetails(planData, locMap, isNodeIndex, builtLocs=[]){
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
        const baseline_sec = Math.round(dist / 7.0); // baseline speed 7 m/s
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
        row.innerHTML = `<b>Route ${r+1}</b> — ${prevLoc.id} → ${locId} <br/>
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
    // when user-provided JSON contains the structure we discussed, use it
    renderOnMap(parsed, readOrdersFromUI());
    el('#plan-result').innerHTML = `<pre>${JSON.stringify(parsed, null, 2)}</pre>`;
  }catch(e){
    alert('Invalid JSON: '+e);
  }
};

el('#clear-map').onclick = ()=>{ clearMap(); el('#plan-result').innerHTML=''; el('#legs').innerHTML=''; };
