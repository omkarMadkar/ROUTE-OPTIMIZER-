/* ===================================
   🚀 SMART ROUTE OPTIMIZER DASHBOARD
   World-Class UI for Pune Quick Commerce
   =================================== */

// Global Variables
let map = null;
let routeLayers = [];
let markerLayers = [];
let optimizedRoutes = null;
let unoptimizedRoutes = null;
let currentOrders = [];
let isLoading = false;

// API Configuration
const API_BASE = '';

// Initialize Dashboard
document.addEventListener('DOMContentLoaded', function() {
    initializeMap();
    initializeEventListeners();
    loadModelStatus();
    addOrder(); // Add first order by default
    addOrder(); // Add second order by default
    
    // Populate sample data after a short delay
    setTimeout(populateSampleData, 500);
});

function populateSampleData() {
    const orderInputs = document.querySelectorAll('.order-input');
    
    if (orderInputs.length >= 2) {
        // First order: Baner to Balewadi
        const firstOrder = orderInputs[0];
        const firstInputs = firstOrder.querySelectorAll('input');
        if (firstInputs.length >= 6) {
            firstInputs[0].value = 'Baner, Pune';
            firstInputs[1].value = '18.5592';
            firstInputs[2].value = '73.7797';
            firstInputs[3].value = 'Balewadi, Pune';
            firstInputs[4].value = '18.5717';
            firstInputs[5].value = '73.7562';
        }
        
        // Second order: Katraj to Kothrud
        const secondOrder = orderInputs[1];
        const secondInputs = secondOrder.querySelectorAll('input');
        if (secondInputs.length >= 6) {
            secondInputs[0].value = 'Katraj, Pune';
            secondInputs[1].value = '18.4487';
            secondInputs[2].value = '73.8516';
            secondInputs[3].value = 'Kothrud, Pune';
            secondInputs[4].value = '18.5033';
            secondInputs[5].value = '73.8077';
        }
    }
}

// ===================================
// MAP INITIALIZATION
// ===================================

function initializeMap() {
    // Initialize Leaflet map centered on Pune
    map = L.map('map').setView([18.5204, 73.8567], 12);
    
    // Add OpenStreetMap tiles with custom styling
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(map);
    
    // Add custom map controls
    map.attributionControl.setPrefix('Smart Route Optimizer');
    
    // Add scale control
    L.control.scale({
        position: 'bottomleft',
        metric: true,
        imperial: false
    }).addTo(map);
}

// ===================================
// EVENT LISTENERS
// ===================================

function initializeEventListeners() {
    // Address search functionality
    const addressInput = document.getElementById('address-search');
    addressInput.addEventListener('input', debounce(handleAddressInput, 300));
    addressInput.addEventListener('focus', () => {
        if (addressInput.value.length >= 2) {
            showAddressSuggestions(addressInput.value);
        }
    });
    addressInput.addEventListener('blur', () => {
        setTimeout(hideAddressSuggestions, 200);
    });
    
    // Map control toggles
    document.getElementById('show-optimized').addEventListener('change', updateMapDisplay);
    document.getElementById('show-unoptimized').addEventListener('change', updateMapDisplay);
    document.getElementById('show-markers').addEventListener('change', updateMapDisplay);
    
    // Close suggestions when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.address-input-container')) {
            hideAddressSuggestions();
        }
    });
}

// ===================================
// UTILITY FUNCTIONS
// ===================================

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `status-indicator status-${type} fade-in`;
    notification.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i>
        <span>${message}</span>
    `;
    
    // Insert at the top of the first section
    const firstSection = document.querySelector('.section .section-content');
    firstSection.insertBefore(notification, firstSection.firstChild);
    
    // Remove after 5 seconds
    setTimeout(() => {
        if (notification.parentNode) {
            notification.remove();
        }
    }, 5000);
}

function toggleSection(header) {
    const section = header.parentElement;
    section.classList.toggle('collapsed');
}

function setLoading(isLoadingState, element = null) {
    isLoading = isLoadingState;
    
    if (element) {
        if (isLoadingState) {
            element.innerHTML = '<div class="loading"><div class="spinner"></div><span>Processing...</span></div>';
        }
    }
    
    // Disable/enable action buttons
    const actionButtons = document.querySelectorAll('.quick-action, .btn-primary');
    actionButtons.forEach(btn => {
        btn.disabled = isLoadingState;
        btn.style.opacity = isLoadingState ? '0.6' : '1';
    });
}

// ===================================
// ADDRESS GEOCODING
// ===================================

function normalizePuneAddress(address) {
    const raw = (address || '').trim().replace(/\s+/g, ' ');
    const lower = raw.toLowerCase();
    if (!raw) return raw;

    const hasPune = lower.includes('pune');
    const hasMaharashtra = lower.includes('maharashtra');
    const hasIndia = lower.includes('india');

    if (hasPune && hasMaharashtra && hasIndia) return raw;
    if (hasPune) {
        const missing = [];
        if (!hasMaharashtra) missing.push('Maharashtra');
        if (!hasIndia) missing.push('India');
        return missing.length ? `${raw}, ${missing.join(', ')}` : raw;
    }
    return `${raw}, Pune, Maharashtra, India`;
}

async function handleAddressInput(event) {
    const query = event.target.value.trim();
    if (query.length >= 2) {
        await showAddressSuggestions(query);
    } else {
        hideAddressSuggestions();
    }
}

async function showAddressSuggestions(query) {
    try {
        const response = await fetch(`${API_BASE}/suggest-addresses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ partial: query, limit: 8 })
        });
        
        const data = await response.json();
        
        if (data.status === 'success' && data.suggestions.length > 0) {
            displayAddressSuggestions(data.suggestions);
        } else {
            hideAddressSuggestions();
        }
    } catch (error) {
        console.error('Error fetching suggestions:', error);
        hideAddressSuggestions();
    }
}

function displayAddressSuggestions(suggestions) {
    const container = document.getElementById('address-suggestions');
    container.innerHTML = '';
    
    suggestions.forEach(suggestion => {
        const item = document.createElement('div');
        item.className = 'suggestion-item';
        item.innerHTML = `
            <i class="fas fa-map-marker-alt"></i>
            <span>${suggestion}</span>
        `;
        
        item.addEventListener('click', () => {
            document.getElementById('address-search').value = suggestion;
            hideAddressSuggestions();
            geocodeAddress();
        });
        
        container.appendChild(item);
    });
    
    container.style.display = 'block';
}

function hideAddressSuggestions() {
    document.getElementById('address-suggestions').style.display = 'none';
}

async function geocodeAddress() {
    const address = document.getElementById('address-search').value.trim();
    if (!address) {
        showNotification('Please enter an address', 'warning');
        return;
    }
    
    const resultContainer = document.getElementById('geocode-result');
    setLoading(true, resultContainer);
    
    try {
        const normalized = normalizePuneAddress(address);
        const response = await fetch(`${API_BASE}/geocode-advanced`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address: normalized })
        });
        
        const data = await response.json();
        
        if (data.status === 'success' && data.result) {
            const result = data.result;

            const lat = result.latitude ?? result.lat;
            const lon = result.longitude ?? result.lon;
            const display = result.address || result.display_name || normalized;
            const confidence = result.confidence ?? 0;
            const source = result.source || 'geocoder';
            
            resultContainer.innerHTML = `
                <div class="status-indicator status-success">
                    <i class="fas fa-check-circle"></i>
                    <div>
                        <strong>${display}</strong><br>
                        <small>📍 ${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)}</small><br>
                        <small>🎯 ${(confidence * 100).toFixed(1)}% confidence | ${source}</small>
                    </div>
                </div>
            `;
            
            // Add marker to map
            addLocationMarker(lat, lon, display, 'geocoded');
            
            // Center map on location
            map.setView([lat, lon], 15);
            
            showNotification('Location found successfully!', 'success');
        } else {
            resultContainer.innerHTML = `
                <div class="status-indicator status-error">
                    <i class="fas fa-exclamation-circle"></i>
                    <span>Could not find location: ${address}</span>
                </div>
            `;
            
            if (data.suggestions && data.suggestions.length > 0) {
                resultContainer.innerHTML += `
                    <div style="margin-top: 8px; font-size: 12px; color: #6b7280;">
                        💡 Suggestions: ${data.suggestions.slice(0, 3).join(', ')}
                    </div>
                `;
            }
            
            showNotification('Location not found', 'error');
        }
    } catch (error) {
        console.error('Geocoding error:', error);
        resultContainer.innerHTML = `
            <div class="status-indicator status-error">
                <i class="fas fa-exclamation-circle"></i>
                <span>Geocoding failed: ${error.message}</span>
            </div>
        `;
        showNotification('Geocoding service error', 'error');
    }
    
    setLoading(false);
}

async function testBatchGeocode() {
    const testAddresses = [
        'Baner', 'Katraj', 'FC Road', 'Koregaon Park', 
        'Hinjewadi Phase 1', 'Phoenix Mall Viman Nagar'
    ];
    
    const resultContainer = document.getElementById('geocode-result');
    setLoading(true, resultContainer);
    
    try {
        const response = await fetch(`${API_BASE}/batch-geocode-advanced`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ addresses: testAddresses })
        });
        
        const data = await response.json();
        
        if (data.status === 'success') {
            let html = `
                <div class="status-indicator status-success">
                    <i class="fas fa-check-circle"></i>
                    <span>Batch test completed: ${data.successful_geocodes}/${data.total_processed} successful</span>
                </div>
                <div style="margin-top: 12px; font-size: 12px;">
            `;
            
            data.results.forEach((result, idx) => {
                const confidence = (result.confidence * 100).toFixed(0);
                const status = result.confidence > 0.5 ? '✅' : '⚠️';
                html += `${status} ${testAddresses[idx]}: ${confidence}%<br>`;
            });
            
            html += '</div>';
            resultContainer.innerHTML = html;
            
            // Add all markers to map
            clearMapLayers();
            data.results.forEach((result, idx) => {
                if (result.confidence > 0.3) {
                    addLocationMarker(result.latitude, result.longitude, testAddresses[idx], 'test');
                }
            });
            
            // Fit map to show all markers
            if (markerLayers.length > 0) {
                const group = new L.featureGroup(markerLayers);
                map.fitBounds(group.getBounds().pad(0.1));
            }
            
            showNotification('Batch geocoding test completed', 'success');
        }
    } catch (error) {
        console.error('Batch geocoding error:', error);
        resultContainer.innerHTML = `
            <div class="status-indicator status-error">
                <i class="fas fa-exclamation-circle"></i>
                <span>Batch test failed: ${error.message}</span>
            </div>
        `;
        showNotification('Batch test failed', 'error');
    }
    
    setLoading(false);
}

// ===================================
// ORDER MANAGEMENT
// ===================================

function addOrder() {
    const container = document.getElementById('orders-container');
    const orderIndex = container.children.length + 1;
    
    const orderCard = document.createElement('div');
    orderCard.className = 'order-card fade-in';
    orderCard.innerHTML = `
        <div class="order-card-header">
            <div class="order-number">Order #${orderIndex}</div>
            <button class="remove-order" onclick="removeOrder(this)">
                <i class="fas fa-trash"></i>
            </button>
        </div>
        
        <div class="location-inputs">
            <div class="location-group">
                <h4><i class="fas fa-store"></i> Store Location</h4>
                <div class="form-group">
                    <label>Store Address</label>
                    <div style="display:flex; gap:8px; align-items: center;">
                        <input type="text" class="form-control" placeholder="Store address in Pune (e.g., Baner)" 
                               data-role="store-address" onchange="geocodeOrderLocation(this)">
                        <button class="btn btn-secondary small-btn" type="button" title="Geocode store address" onclick="geocodeOrderLocation(this.closest('.form-group').querySelector('[data-role=store-address]'))">📍</button>
                    </div>
                    <small style="color:#6b7280;display:block;margin-top:6px;">Tip: click 📍 after typing address to auto-fill coordinates</small>
                </div>
                <div class="coordinate-pair">
                    <div>
                        <label style="font-size:12px;color:#374151;margin-bottom:6px;display:block;">Latitude</label>
                        <input type="number" class="form-control" placeholder="Latitude" data-role="store-lat" step="any">
                    </div>
                    <div>
                        <label style="font-size:12px;color:#374151;margin-bottom:6px;display:block;">Longitude</label>
                        <input type="number" class="form-control" placeholder="Longitude" data-role="store-lon" step="any">
                    </div>
                </div>
            </div>
            
            <div class="location-group">
                <h4><i class="fas fa-user"></i> Customer Location</h4>
                <div class="form-group">
                    <label>Customer Address</label>
                    <div style="display:flex; gap:8px; align-items: center;">
                        <input type="text" class="form-control" placeholder="Customer address in Pune (e.g., Kothrud)" 
                               data-role="customer-address" onchange="geocodeOrderLocation(this)">
                        <button class="btn btn-secondary small-btn" type="button" title="Geocode customer address" onclick="geocodeOrderLocation(this.closest('.form-group').querySelector('[data-role=customer-address]'))">📍</button>
                    </div>
                    <small style="color:#6b7280;display:block;margin-top:6px;">Tip: ensure full locality name for better accuracy</small>
                </div>
                <div class="coordinate-pair">
                    <div>
                        <label style="font-size:12px;color:#374151;margin-bottom:6px;display:block;">Latitude</label>
                        <input type="number" class="form-control" placeholder="Latitude" data-role="customer-lat" step="any">
                    </div>
                    <div>
                        <label style="font-size:12px;color:#374151;margin-bottom:6px;display:block;">Longitude</label>
                        <input type="number" class="form-control" placeholder="Longitude" data-role="customer-lon" step="any">
                    </div>
                </div>
            </div>
        </div>
    `;
    
    container.appendChild(orderCard);
}

function removeOrder(button) {
    const orderCard = button.closest('.order-card');
    orderCard.style.animation = 'fadeOut 0.3s ease-out';
    setTimeout(() => {
        orderCard.remove();
        updateOrderNumbers();
    }, 300);
}

function updateOrderNumbers() {
    const orderCards = document.querySelectorAll('.order-card');
    orderCards.forEach((card, index) => {
        const numberElement = card.querySelector('.order-number');
        numberElement.textContent = `Order #${index + 1}`;
    });
}

async function geocodeOrderLocation(input) {
    const address = input.value.trim();
    if (!address) return;
    
    const orderCard = input.closest('.order-card');
    const isStore = input.dataset.role === 'store-address';
    
    try {
        // Add loading indicator
        input.style.background = 'linear-gradient(90deg, #f3f4f6 0%, #e5e7eb 50%, #f3f4f6 100%)';
        input.style.backgroundSize = '200% 100%';
        input.style.animation = 'shimmer 1.5s infinite';
        
        const normalized = normalizePuneAddress(address);
        const response = await fetch(`${API_BASE}/geocode-advanced`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address: normalized })
        });
        
        const data = await response.json();
        console.log('Geocoding response:', data);
        
        if (data.status === 'success' && data.result) {
            const result = data.result;
            console.log('Geocoding result:', result);
            
            // Update coordinate inputs
            const latInput = orderCard.querySelector(`[data-role="${isStore ? 'store' : 'customer'}-lat"]`);
            const lonInput = orderCard.querySelector(`[data-role="${isStore ? 'store' : 'customer'}-lon"]`);
            
            // Handle different response formats
            const lat = result.latitude || result.lat;
            const lon = result.longitude || result.lon;
            
            console.log('Extracted coordinates:', lat, lon);
            
            if (lat && lon) {
                latInput.value = parseFloat(lat).toFixed(6);
                lonInput.value = parseFloat(lon).toFixed(6);
                console.log('Updated inputs with:', latInput.value, lonInput.value);
            }
            // Mark as filled for visual styling
            latInput.classList.add('filled');
            lonInput.classList.add('filled');
            
            // Visual feedback
            input.style.background = '#d1fae5';
            input.style.animation = 'none';
            
            setTimeout(() => {
                input.style.background = '';
            }, 2000);
            
        } else {
            // Error feedback
            input.style.background = '#fee2e2';
            input.style.animation = 'none';
            
            setTimeout(() => {
                input.style.background = '';
            }, 2000);
        }
    } catch (error) {
        console.error('Geocoding error:', error);
        input.style.background = '#fee2e2';
        input.style.animation = 'none';
        
        setTimeout(() => {
            input.style.background = '';
        }, 2000);
    }
}

async function ensureOrdersGeocoded(orderCards) {
    // Find all address inputs that have missing coords
    const needs = [];
    orderCards.forEach((card, idx) => {
        const storeAddressEl = card.querySelector('[data-role="store-address"]');
        const customerAddressEl = card.querySelector('[data-role="customer-address"]');
        const storeLatEl = card.querySelector('[data-role="store-lat"]');
        const storeLonEl = card.querySelector('[data-role="store-lon"]');
        const customerLatEl = card.querySelector('[data-role="customer-lat"]');
        const customerLonEl = card.querySelector('[data-role="customer-lon"]');

        const storeAddress = storeAddressEl?.value?.trim() || '';
        const customerAddress = customerAddressEl?.value?.trim() || '';

        const storeLat = parseFloat(storeLatEl?.value);
        const storeLon = parseFloat(storeLonEl?.value);
        const customerLat = parseFloat(customerLatEl?.value);
        const customerLon = parseFloat(customerLonEl?.value);

        if (storeAddress && (isNaN(storeLat) || isNaN(storeLon))) {
            needs.push({ kind: 'store', idx, card, address: storeAddress });
        }
        if (customerAddress && (isNaN(customerLat) || isNaN(customerLon))) {
            needs.push({ kind: 'customer', idx, card, address: customerAddress });
        }
    });

    if (needs.length === 0) return { success: true };

    const addresses = needs.map(n => normalizePuneAddress(n.address));

    const response = await fetch(`${API_BASE}/batch-geocode-advanced`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addresses })
    });

    if (!response.ok) {
        const text = await response.text();
        return { success: false, error: `Geocoding service failed (${response.status}): ${text}` };
    }

    const data = await response.json();
    if (data.status !== 'success' || !Array.isArray(data.results)) {
        return { success: false, error: 'Unexpected geocoding response from server' };
    }

    const failures = [];

    data.results.forEach((result, i) => {
        const need = needs[i];
        const card = need.card;

        if (!result || result.success === false) {
            failures.push({
                address: need.address,
                normalized: addresses[i],
                error: result?.error || 'Could not geocode',
                suggestions: result?.suggestions || []
            });
            return;
        }

        const lat = result.latitude ?? result.lat;
        const lon = result.longitude ?? result.lon;

        if (lat == null || lon == null || isNaN(parseFloat(lat)) || isNaN(parseFloat(lon))) {
            failures.push({
                address: need.address,
                normalized: addresses[i],
                error: 'Geocoder returned invalid coordinates',
                suggestions: result?.suggestions || []
            });
            return;
        }

        const latInput = card.querySelector(`[data-role="${need.kind}-lat"]`);
        const lonInput = card.querySelector(`[data-role="${need.kind}-lon"]`);

        latInput.value = parseFloat(lat).toFixed(6);
        lonInput.value = parseFloat(lon).toFixed(6);
        latInput.classList.add('filled');
        lonInput.classList.add('filled');
    });

    if (failures.length > 0) {
        return { success: false, failures };
    }

    return { success: true };
}

// Add CSS for shimmer animation
const shimmerCSS = `
@keyframes shimmer {
    0% { background-position: -200% 0; }
    100% { background-position: 200% 0; }
}

@keyframes fadeOut {
    from { opacity: 1; transform: translateX(0); }
    to { opacity: 0; transform: translateX(-100%); }
}
`;

const style = document.createElement('style');
style.textContent = shimmerCSS;
document.head.appendChild(style);

// ===================================
// ROUTE PLANNING
// ===================================

async function planRoute() {
    console.log('planRoute called');

    const orderCards = Array.from(document.querySelectorAll('.order-card'));
    // Auto-geocode any missing coordinates before collecting orders
    const geocodeResult = await ensureOrdersGeocoded(orderCards);
    if (!geocodeResult.success) {
        if (geocodeResult.failures && geocodeResult.failures.length) {
            const first = geocodeResult.failures[0];
            const suggestionText = (first.suggestions && first.suggestions.length)
                ? ` Suggestions: ${first.suggestions.slice(0, 3).join(', ')}`
                : '';
            showNotification(`Could not geocode "${first.address}".${suggestionText}`, 'error');
        } else {
            showNotification(geocodeResult.error || 'Geocoding failed', 'error');
        }
        return;
    }

    const orders = collectOrderData();
    console.log('Collected orders:', orders);
    
    if (!orders || orders.length === 0) {
        showNotification('Please add at least one order with valid coordinates', 'warning');
        return;
    }
    
    const numRiders = parseInt(document.getElementById('num-riders').value) || 2;
    const resultContainer = document.getElementById('results-container');
    
    setLoading(true, resultContainer);
    
    try {
        // Collect additional configuration
        const useMlOptimization = document.getElementById('use-ml-optimization')?.checked ?? true;
        const useDriverProfiles = document.getElementById('use-driver-profiles')?.checked ?? false;
        const driverProfiles = useDriverProfiles ? collectDriverProfiles() : null;
        
        const requestData = {
            orders: orders,
            num_riders: numRiders,
            use_ml_optimization: useMlOptimization,
            driver_profiles: driverProfiles
        };
        
        console.log('Sending request data:', requestData);
        
        const response = await fetch(`${API_BASE}/plan-route`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        });
        
        console.log('Response status:', response.status);
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('Response error text:', errorText);
            
            try {
                const errorData = JSON.parse(errorText);
                const detail = errorData.detail;
                if (detail && typeof detail === 'object') {
                    // Backend may return structured error details
                    const msg = detail.message || detail.error || JSON.stringify(detail);
                    throw new Error(msg);
                }
                throw new Error(detail || `HTTP ${response.status}: ${response.statusText}`);
            } catch (parseError) {
                throw new Error(`HTTP ${response.status}: ${response.statusText} - ${errorText}`);
            }
        }
        
        const data = await response.json();
        console.log('Route planning response:', data);
        
        // Validate response structure
        if (!data) {
            throw new Error('No data received from server');
        }
        
        if (!data.routes) {
            console.error('Missing routes in response:', data);
            throw new Error('Server response missing routes data');
        }
        
        if (!Array.isArray(data.routes)) {
            console.error('Routes is not an array:', typeof data.routes, data.routes);
            throw new Error('Invalid routes data format - expected array');
        }
        
        if (data.routes.length === 0) {
            throw new Error('No routes generated - check your order coordinates and constraints');
        }
        
    // Store for display and toggles
    optimizedRoutes = data; // entire payload including routes and quality
    
    // DEBUG: Log the actual data to see timestamps
    console.log('🕐 DEBUG: Received route data:', JSON.stringify(data, null, 2));

    // Display results
    displayRouteResults(data, 'optimized');
    
    // Display detailed route information
    console.log('🔧 About to call displayDetailedRouteInformation with data:', data);
    
    // Simple direct approach to ensure it works
    const routeDetailsContainer = document.getElementById('route-details-container');
    if (routeDetailsContainer && data && data.routes) {
        console.log('🎯 Direct route details update');
        let html = '<div class="route-cards">';
        
        data.routes.forEach((route, index) => {
            const locations = route.locations || [];
            const totalDistance = route.total_distance_km || route.total_distance || 0;
            const totalTime = route.total_time || route.total_time_minutes || 0;
            
            html += `
                <div style="background: white; border: 2px solid #e5e7eb; border-radius: 12px; padding: 20px; margin-bottom: 16px;">
                    <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 16px;">
                        <div style="width: 48px; height: 48px; background: linear-gradient(135deg, #ef4444, #dc2626); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 18px;">
                            D${index + 1}
                        </div>
                        <div>
                            <h3 style="margin: 0; color: #1f2937;">Driver ${index + 1}</h3>
                            <p style="margin: 0; color: #6b7280; font-size: 14px;">Route Assigned</p>
                        </div>
                    </div>
                    
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px;">
                        <div style="text-align: center; padding: 12px; background: #fef2f2; border-radius: 8px;">
                            <div style="font-size: 18px; font-weight: bold; color: #dc2626;">${locations.length}</div>
                            <div style="font-size: 12px; color: #6b7280;">Stops</div>
                        </div>
                        <div style="text-align: center; padding: 12px; background: #fef2f2; border-radius: 8px;">
                            <div style="font-size: 18px; font-weight: bold; color: #dc2626;">${totalDistance.toFixed(1)}</div>
                            <div style="font-size: 12px; color: #6b7280;">km</div>
                        </div>
                        <div style="text-align: center; padding: 12px; background: #fef2f2; border-radius: 8px;">
                            <div style="font-size: 18px; font-weight: bold; color: #dc2626;">${totalTime.toFixed(0)}</div>
                            <div style="font-size: 12px; color: #6b7280;">min</div>
                        </div>
                    </div>
                    
                    <div style="background: #f8fafc; padding: 16px; border-radius: 8px;">
                        <h4 style="margin: 0 0 12px 0; color: #374151; font-size: 14px;">🚚 Delivery Route</h4>
                        <div style="font-size: 13px; color: #6b7280;">
            `;
            
            locations.forEach((location, locIndex) => {
                const isStore = location.id && location.id.includes('store');
                const icon = isStore ? '🏪' : '📦';
                const type = isStore ? 'Pickup' : 'Delivery';
                
                html += `
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 8px; background: white; border-radius: 6px;">
                        <div style="background: #dc2626; color: white; border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: bold;">
                            ${locIndex + 1}
                        </div>
                        <div>
                            <div style="font-weight: 500;">${icon} ${location.id}</div>
                            <div style="font-size: 11px; color: #9ca3af;">${type}</div>
                        </div>
                    </div>
                `;
            });
            
            html += `
                        </div>
                    </div>
                </div>
            `;
        });
        
        html += '</div>';
        routeDetailsContainer.innerHTML = html;
        console.log('✅ Route details updated successfully');
    } else {
        console.error('❌ Container or data missing:', {
            container: !!routeDetailsContainer,
            data: !!data,
            routes: data?.routes?.length || 0
        });
    }
    
    // Display ML insights
    displayMLInsights(data);
    
    // Visualize routes on map
    visualizeRoutes(data.routes, 'optimized');
        showNotification('Routes optimized successfully!', 'success');
        
    } catch (error) {
        console.error('Route planning error:', error);
        displayRouteResults(null, 'error');
        showNotification(`Route planning failed: ${error.message}`, 'error');
    } finally {
        setLoading(false);
    }
}

async function compareRoutes() {
    console.log('compareRoutes called');
    
    const orders = collectOrderData();
    console.log('Orders for comparison:', orders);
    
    if (!orders || orders.length === 0) {
        showNotification('Please add at least one order with valid coordinates', 'warning');
        return;
    }
    
    const numRiders = parseInt(document.getElementById('num-riders').value) || 2;
    const resultContainer = document.getElementById('results-container');
    
    setLoading(true, resultContainer);
    
    try {
        const requestData = {
            orders: orders,
            num_riders: numRiders
        };
        
        console.log('Sending comparison request:', requestData);
        
        const response = await fetch(`${API_BASE}/compare-routes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        });
        
        console.log('Comparison response status:', response.status);
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('Comparison error response:', errorText);
            
            try {
                const errorData = JSON.parse(errorText);
                const detail = errorData.detail;
                if (detail && typeof detail === 'object') {
                    const msg = detail.message || detail.error || JSON.stringify(detail);
                    throw new Error(msg);
                }
                throw new Error(detail || `HTTP ${response.status}: ${response.statusText}`);
            } catch (parseError) {
                throw new Error(`HTTP ${response.status}: ${response.statusText} - ${errorText}`);
            }
        }
        
        const data = await response.json();
        console.log('Route comparison response:', data);
        
        // Validate response structure
        if (!data) {
            throw new Error('No comparison data received from server');
        }
        
        if (!data.optimized_routes || !data.unoptimized_routes) {
            console.error('Missing route data in comparison:', data);
            throw new Error('Invalid comparison response - missing route data');
        }
        
        // Store for visualization and toggles
        optimizedRoutes = data.optimized_routes; // { routes: [...], quality_metrics: {...} }
        unoptimizedRoutes = data.unoptimized_routes;

        // Display comparison results
        displayComparisonResults(data);

        // Visualize both route types: clear once for optimized, then overlay unoptimized
        console.debug('Compare Routes: optimizedRoutes.routes length=', optimizedRoutes.routes?.length, 'unoptimizedRoutes.routes length=', unoptimizedRoutes.routes?.length);
        if (optimizedRoutes && Array.isArray(optimizedRoutes.routes)) {
            console.debug('Rendering optimized routes...');
            visualizeRoutes(optimizedRoutes.routes, 'optimized', true); // clear first
        }
        if (unoptimizedRoutes && Array.isArray(unoptimizedRoutes.routes) && document.getElementById('show-unoptimized').checked) {
            console.debug('Rendering unoptimized routes (overlay)...');
            visualizeRoutes(unoptimizedRoutes.routes, 'unoptimized', false); // overlay
        }
        
        showNotification('Route comparison completed successfully!', 'success');
        
    } catch (error) {
        console.error('Route comparison error:', error);
        displayRouteResults(null, 'error');
        showNotification(`Route comparison failed: ${error.message}`, 'error');
    } finally {
        setLoading(false);
    }
}

function collectOrderData() {
    const orders = [];
    const orderCards = document.querySelectorAll('.order-card');
    
    if (orderCards.length === 0) {
        console.warn('No order cards found');
        return orders;
    }
    
    orderCards.forEach((card, index) => {
        try {
            const storeLatEl = card.querySelector('[data-role="store-lat"]');
            const storeLonEl = card.querySelector('[data-role="store-lon"]');
            const customerLatEl = card.querySelector('[data-role="customer-lat"]');
            const customerLonEl = card.querySelector('[data-role="customer-lon"]');
            
            // Get address names from input fields
            const storeAddressEl = card.querySelector('[data-role="store-address"]');
            const customerAddressEl = card.querySelector('[data-role="customer-address"]');
            
            if (!storeLatEl || !storeLonEl || !customerLatEl || !customerLonEl) {
                console.warn(`Missing coordinate inputs in order card ${index + 1}`);
                return;
            }
            
            const storeLat = parseFloat(storeLatEl.value);
            const storeLon = parseFloat(storeLonEl.value);
            const customerLat = parseFloat(customerLatEl.value);
            const customerLon = parseFloat(customerLonEl.value);
            
            // Get actual address names or fallback to generic names
            const storeAddress = storeAddressEl?.value?.trim() || `Store ${index + 1}`;
            const customerAddress = customerAddressEl?.value?.trim() || `Customer ${index + 1}`;
            
            if (!isNaN(storeLat) && !isNaN(storeLon) && !isNaN(customerLat) && !isNaN(customerLon)) {
                orders.push({
                    order_id: `order_${index + 1}`,
                    store: {
                        id: storeAddress,
                        lat: storeLat,
                        lon: storeLon
                    },
                    customer: {
                        id: customerAddress,
                        lat: customerLat,
                        lon: customerLon
                    },
                    earliest: 0,
                    latest: 24 * 3600
                });
            } else {
                console.warn(`Invalid coordinates in order card ${index + 1}:`, {storeLat, storeLon, customerLat, customerLon});
            }
        } catch (error) {
            console.error(`Error processing order card ${index + 1}:`, error);
        }
    });
    
    
    console.log(`Collected ${orders.length} valid orders out of ${orderCards.length} cards`);
    return orders;
}

function displayRouteResults(data, type) {
    const container = document.getElementById('results-container');
    
    if (!data) {
        container.innerHTML = `
            <div class="status-indicator status-error">
                <i class="fas fa-exclamation-circle"></i>
                <span>No route data received</span>
            </div>
        `;
        return;
    }
    
    if (!data.routes || !Array.isArray(data.routes)) {
        container.innerHTML = `
            <div class="status-indicator status-error">
                <i class="fas fa-exclamation-circle"></i>
                <span>Invalid route data structure - missing routes array</span>
            </div>
        `;
        console.error('Invalid data structure:', data);
        return;
    }

    let html = `
        <div class="status-indicator status-success">
            <i class="fas fa-check-circle"></i>
            <span>🚀 Optimized Delivery Routes Generated (No Depot Returns)</span>
        </div>
    `;
    
    // Display enhanced quality metrics
    if (data.solution_quality) {
        html += `
            <div class="metrics-grid">
                <div class="metric-card" style="background: linear-gradient(135deg, #10b981, #059669);">
                    <div class="metric-value">${data.solution_quality.total_time_minutes?.toFixed(0) || 'N/A'}</div>
                    <div class="metric-label">Total Delivery Time (min)</div>
                </div>
                <div class="metric-card" style="background: linear-gradient(135deg, #3b82f6, #2563eb);">
                    <div class="metric-value">${data.solution_quality.total_distance_km?.toFixed(1) || 'N/A'}</div>
                    <div class="metric-label">Total Distance (km)</div>
                </div>
                <div class="metric-card" style="background: linear-gradient(135deg, #f59e0b, #d97706);">
                    <div class="metric-value">${data.solution_quality.efficiency_score?.toFixed(1) || 'N/A'}</div>
                    <div class="metric-label">Efficiency Score</div>
                </div>
                <div class="metric-card" style="background: linear-gradient(135deg, #ef4444, #dc2626);">
                    <div class="metric-value">${data.routes.length}</div>
                    <div class="metric-label">Active Drivers</div>
                </div>
            </div>
        `;
    }
    
    // Display enhanced driver information with delivery times
    html += `<div style="margin-top: 20px;">`;
    html += `<h4 style="margin-bottom: 16px; color: #374151; font-size: 18px; display: flex; align-items: center; gap: 8px;"><i class="fas fa-truck"></i> Delivery Route Details with Times:</h4>`;
    
    if (data.routes && data.routes.length > 0) {
        data.routes.forEach((route, index) => {
            try {
                const locations = route.locations || [];
                const totalStops = locations.length;
                const totalTime = route.total_time || route.total_time_minutes || 0;
                const totalDistance = route.total_distance_km || route.total_distance || 0;
                // Use current time if no start time provided
                const now = new Date();
                const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
                const startTime = route.estimated_start_time || currentTime;
                const endTime = route.estimated_completion_time || 'TBD';
                const deliveryCount = route.delivery_count || 0;
                const pickupCount = route.pickup_count || 0;
                
                html += `
                    <div style="margin-bottom: 20px; padding: 20px; background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%); border: 2px solid #e5e7eb; border-radius: 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                        <div style="display: flex; align-items: center; justify-content: between; margin-bottom: 16px;">
                            <div style="display: flex; align-items: center; gap: 12px;">
                                <div style="width: 48px; height: 48px; background: linear-gradient(135deg, #ef4444, #dc2626); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 18px;">
                                    D${index + 1}
                                </div>
                                <div>
                                    <h3 style="margin: 0; color: #1f2937; font-size: 18px;">Driver ${index + 1} - Optimized Route</h3>
                                    <p style="margin: 0; color: #6b7280; font-size: 14px;">🕐 ${startTime} - ${endTime} | No depot return required</p>
                                </div>
                            </div>
                            <div style="background: #10b981; color: white; padding: 6px 12px; border-radius: 20px; font-size: 12px; font-weight: bold;">
                                ✅ OPTIMIZED
                            </div>
                        </div>
                        
                        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px;">
                            <div style="background: white; padding: 12px; border-radius: 8px; text-align: center; border: 1px solid #e5e7eb;">
                                <div style="font-size: 20px; font-weight: bold; color: #ef4444;">${totalStops}</div>
                                <div style="font-size: 11px; color: #6b7280;">Total Stops</div>
                            </div>
                            <div style="background: white; padding: 12px; border-radius: 8px; text-align: center; border: 1px solid #e5e7eb;">
                                <div style="font-size: 20px; font-weight: bold; color: #3b82f6;">${totalDistance.toFixed(1)}</div>
                                <div style="font-size: 11px; color: #6b7280;">Distance (km)</div>
                            </div>
                            <div style="background: white; padding: 12px; border-radius: 8px; text-align: center; border: 1px solid #e5e7eb;">
                                <div style="font-size: 20px; font-weight: bold; color: #10b981;">${totalTime.toFixed(0)}</div>
                                <div style="font-size: 11px; color: #6b7280;">Time (min)</div>
                            </div>
                            <div style="background: white; padding: 12px; border-radius: 8px; text-align: center; border: 1px solid #e5e7eb;">
                                <div style="font-size: 20px; font-weight: bold; color: #f59e0b;">${pickupCount}/${deliveryCount}</div>
                                <div style="font-size: 11px; color: #6b7280;">Pickup/Delivery</div>
                            </div>
                        </div>
                        
                        <div style="background: white; padding: 16px; border-radius: 8px; border: 1px solid #e5e7eb;">
                            <h5 style="margin: 0 0 12px 0; color: #374151; font-size: 14px; display: flex; align-items: center; gap: 6px;"><i class="fas fa-route"></i> Delivery Timeline:</h5>
                            <div style="max-height: 200px; overflow-y: auto;">
                `;
                
                // Display detailed timeline
                if (locations.length > 0) {
                    locations.forEach((loc, idx) => {
                        // Use actual estimated_arrival or calculate from current time as fallback
                        let arrivalTime = loc.estimated_arrival;
                        console.log(`🕐 DEBUG: Location ${idx} - estimated_arrival from backend:`, loc.estimated_arrival);
                        if (!arrivalTime) {
                            const now = new Date();
                            const fallbackTime = new Date(now.getTime() + (idx * 30 * 60000)); // Add 30 minutes per stop
                            arrivalTime = fallbackTime.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', hour12: true});
                            console.log(`🕐 DEBUG: Location ${idx} - using fallback time:`, arrivalTime);
                        } else {
                            console.log(`🕐 DEBUG: Location ${idx} - using backend time:`, arrivalTime);
                        }
                        const actionIcon = loc.icon || (loc.location_type === 'store' ? '🏪' : '📦');
                        const actionColor = loc.location_type === 'store' ? '#10b981' : '#ef4444';
                        const serviceTime = loc.service_time_minutes || (loc.location_type === 'store' ? 5 : 3);
                        
                        html += `
                            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 10px; padding: 10px; background: #f8fafc; border-radius: 6px; border-left: 4px solid ${actionColor};">
                                <div style="background: ${actionColor}; color: white; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: bold;">
                                    ${idx + 1}
                                </div>
                                <div style="flex: 1;">
                                    <div style="font-weight: 600; color: #1f2937; font-size: 13px;">${actionIcon} ${loc.id}</div>
                                    <div style="font-size: 11px; color: #6b7280; margin-top: 2px;">
                                        🕐 ${arrivalTime} | ${loc.action || 'Visit'} (${serviceTime}min)
                                        ${loc.leg_distance_km ? ` | 📏 ${loc.leg_distance_km}km from previous` : ''}
                                    </div>
                                </div>
                                <div style="background: ${actionColor}; color: white; padding: 4px 8px; border-radius: 12px; font-size: 10px; font-weight: bold;">
                                    ${loc.action || 'VISIT'}
                                </div>
                            </div>
                        `;
                    });
                } else {
                    html += `<p style="color: #6b7280; font-style: italic; text-align: center;">No stops assigned to this driver</p>`;
                }
                
                html += `
                            </div>
                        </div>
                        
                        <div style="margin-top: 12px; padding: 12px; background: #f0f9ff; border-radius: 6px; border: 1px solid #bfdbfe;">
                            <div style="font-size: 12px; color: #1e40af;">
                                <strong>💡 Route Benefits:</strong> 
                                No depot return saves ~${Math.round(totalDistance * 0.2)} km and ${Math.round(totalTime * 0.15)} minutes | 
                                Optimized sequence reduces travel time | 
                                Real-time arrival estimates provided
                            </div>
                        </div>
                    </div>`;
            } catch (error) {
                console.error('Error displaying route details:', error);
                html += `
                    <div style="margin-bottom: 12px; padding: 16px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; color: #dc2626;">
                        <strong>Driver ${index + 1}:</strong> Error displaying route details - ${error.message}
                    </div>
                `;
            }
        });
    } else {
        html += `
            <div style="text-align: center; padding: 40px; color: #6b7280;">
                <i class="fas fa-exclamation-triangle" style="font-size: 48px; margin-bottom: 16px; opacity: 0.5;"></i>
                <p>No optimized routes generated. Please check your order data and try again.</p>
            </div>
        `;
    }
    
    html += '</div>';
    
    // Add enhanced summary info
    if (data.optimization_summary) {
        html += `
            <div style="margin-top: 20px; padding: 16px; background: linear-gradient(135deg, #f0f9ff 0%, #dbeafe 100%); border-radius: 8px; border: 1px solid #3b82f6;">
                <h5 style="margin: 0 0 8px 0; color: #1e40af; display: flex; align-items: center; gap: 6px;"><i class="fas fa-chart-line"></i> Optimization Summary:</h5>
                <div style="font-size: 13px; color: #1e40af;">
                    <strong>Method:</strong> ${data.optimization_summary.method_used || 'Geographic Clustering'} | 
                    <strong>Efficiency:</strong> ${data.optimization_summary.optimization_score?.toFixed(1) || 'N/A'} deliveries/hour | 
                    <strong>Utilization:</strong> ${data.optimization_summary.num_vehicles_used || 0}/${data.optimization_summary.total_deliveries || 0} drivers/orders
                </div>
            </div>
        `;
    }
    
    container.innerHTML = html;
}

function displayComparisonResults(data) {
    const container = document.getElementById('results-container');
    const improvement = data.comparison.improvement_metrics;
    
    let html = `
        <div class="status-indicator status-success">
            <i class="fas fa-chart-line"></i>
            <span>Route comparison completed</span>
        </div>
        
        <div style="margin: 16px 0; padding: 16px; background: #f0f9ff; border-radius: 8px; border-left: 4px solid #0ea5e9;">
            <h4 style="margin-bottom: 8px; color: #0c4a6e;"><i class="fas fa-lightbulb"></i> ${data.comparison.recommendation.recommendation}</h4>
            <p style="font-size: 13px; color: #075985; margin-bottom: 8px;">${data.comparison.recommendation.reason}</p>
            <ul style="font-size: 12px; color: #0c4a6e; margin-left: 16px;">
    `;
    
    data.comparison.recommendation.benefits.forEach(benefit => {
        html += `<li>${benefit}</li>`;
    });
    
    html += `
            </ul>
        </div>
        
        <div class="metrics-grid">
            <div class="metric-card" style="background: #10b981;">
                <div class="metric-value">${improvement.time_savings_percent || 0}%</div>
                <div class="metric-label">Time Saved</div>
            </div>
            <div class="metric-card" style="background: #f59e0b;">
                <div class="metric-value">${improvement.distance_savings_percent || 0}%</div>
                <div class="metric-label">Distance Saved</div>
            </div>
        </div>
        
        <div style="margin-top: 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 13px;">
            <div>
                <strong style="color: #10b981;">✅ Optimized Route:</strong><br>
                Time: ${data.optimized_routes.quality_metrics.total_time_minutes?.toFixed(0) || 'N/A'} min<br>
                Distance: ${data.optimized_routes.quality_metrics.total_distance_km?.toFixed(1) || 'N/A'} km
            </div>
            <div>
                <strong style="color: #ef4444;">📊 Unoptimized Route:</strong><br>
                Time: ${data.unoptimized_routes.quality_metrics.total_time_minutes?.toFixed(0) || 'N/A'} min<br>
                Distance: ${data.unoptimized_routes.quality_metrics.total_distance_km?.toFixed(1) || 'N/A'} km
            </div>
        </div>
    `;
    
    container.innerHTML = html;
}

function updatePerformanceMetrics(metrics) {
    document.getElementById('time-savings').textContent = `${metrics.time_savings_percent || 0}%`;
    document.getElementById('distance-savings').textContent = `${metrics.distance_savings_percent || 0}%`;
}

// ===================================
// MAP VISUALIZATION
// ===================================

function clearMapLayers() {
    // Clear existing route layers
    routeLayers.forEach(layer => {
        if (map.hasLayer(layer)) {
            map.removeLayer(layer);
        }
    });
    routeLayers = [];
    
    // Clear existing marker layers
    markerLayers.forEach(layer => {
        if (map.hasLayer(layer)) {
            map.removeLayer(layer);
        }
    });
    markerLayers = [];
}

function addLocationMarker(lat, lon, title, type = 'default') {
    const iconConfig = {
        'default': { color: '#667eea', icon: 'fa-map-marker-alt' },
        'store': { color: '#10b981', icon: 'fa-store' },
        'customer': { color: '#f59e0b', icon: 'fa-user' },
        'depot': { color: '#ef4444', icon: 'fa-warehouse' },
        'geocoded': { color: '#8b5cf6', icon: 'fa-search-location' },
        'test': { color: '#06b6d4', icon: 'fa-vial' }
    };
    
    const config = iconConfig[type] || iconConfig['default'];
    
    const customIcon = L.divIcon({
        html: `<i class="fas ${config.icon}" style="color: ${config.color}; font-size: 16px;"></i>`,
        iconSize: [20, 20],
        className: 'custom-marker'
    });
    
    // Coerce to numbers and validate
    const latNum = Number(lat);
    const lonNum = Number(lon);
    if (isNaN(latNum) || isNaN(lonNum)) {
        console.warn('Attempted to add marker with invalid coordinates:', lat, lon, title);
        return null;
    }

    const popupHtml = `<strong>${title}</strong><br>📍 ${latNum.toFixed(6)}, ${lonNum.toFixed(6)}`;

    const marker = L.marker([latNum, lonNum], { icon: customIcon, riseOnHover: true, zIndexOffset: 1000 })
        .bindPopup(popupHtml)
        .addTo(map);

    markerLayers.push(marker);
    return marker;
}

// === ENHANCED visualizeRoutes with REAL OSRM ROUTING ===
// === FIXED visualizeRoutes function with working OSRM ===
// === SINGLE OPTIMIZED ROUTE VISUALIZATION ===
async function visualizeRoutes(routes, type = 'optimized', clear = true) {
    console.log('🚀 Enhanced visualizeRoutes called with delivery times');
    console.log('Routes data:', routes);
    
    // Define colors for different drivers
    const driverColors = [
        '#ef4444', // Red for Driver 1
        '#3b82f6', // Blue for Driver 2  
        '#10b981', // Green for Driver 3
        '#f59e0b', // Yellow for Driver 4
        '#8b5cf6', // Purple for Driver 5
        '#06b6d4', // Cyan for Driver 6
        '#f97316', // Orange for Driver 7
        '#ec4899'  // Pink for Driver 8
    ];
    
    if (clear) clearMapLayers();
    
    if (!routes || !Array.isArray(routes)) {
        console.error('❌ Invalid routes data:', routes);
        return;
    }
    
    console.log(`🎨 Drawing ${routes.length} driver routes with different colors`);
    
    // Draw each route separately with different colors
    for (let routeIndex = 0; routeIndex < routes.length; routeIndex++) {
        const route = routes[routeIndex];
        const driverColor = driverColors[routeIndex % driverColors.length];
        const driverName = `Driver ${routeIndex + 1}`;
        
        console.log(`🚗 Processing ${driverName} route with color ${driverColor}`);
        
        await drawSingleDriverRoute(route, routeIndex, driverColor, driverName);
    }
}

// New function to draw individual driver routes
async function drawSingleDriverRoute(route, driverIndex, color, driverName) {
    const locations = route.locations || [];
    
    if (locations.length < 2) {
        console.log(`⚠️ ${driverName} has insufficient locations (${locations.length})`);
        return;
    }
    
    // Collect locations for this specific driver (excluding depot)
    const driverLocations = [];
    const routeLocations = route.locations || [];
    
    routeLocations.forEach((location, locIndex) => {
        const lat = parseFloat(location.lat);
        const lon = parseFloat(location.lon);
        
        // Skip depot locations - we don't want to return to depot
        if (location.id && location.id.toLowerCase().includes('depot')) {
            return;
        }
        
        if (!isNaN(lat) && !isNaN(lon)) {
            const isStore = location.id && location.id.includes('store');
            
            driverLocations.push({
                lat: lat,
                lon: lon,
                id: location.id,
                type: isStore ? 'store' : 'customer',
                location_type: location.location_type || (isStore ? 'store' : 'customer'),
                action: location.action || (isStore ? 'Pickup' : 'Delivery'),
                routeIndex: driverIndex,
                originalIndex: locIndex,
                estimated_arrival: location.estimated_arrival,
                estimated_departure: location.estimated_departure
            });
        }
    });
    
    console.log(`📍 ${driverName} has ${driverLocations.length} delivery locations`);
    
    if (driverLocations.length < 2) {
        console.warn(`${driverName} has insufficient locations for route drawing`);
        return;
    }
    
    // === OPTIMIZE THE ORDER FOR SHORTEST PATH ===
    const optimizedSequence = optimizeLocationSequence(driverLocations);
    console.log(`🎯 ${driverName} optimized sequence:`, optimizedSequence.map(loc => loc.id));
    
    // === CREATE OPTIMIZED ROUTE WITH REAL ROADS ===
    try {
        console.log(`🗺️ Creating optimized route for ${driverName}...`);
        
        const waypoints = optimizedSequence.map(loc => ({
            lat: loc.lat,
            lon: loc.lon,
            id: loc.id,
            type: loc.type
        }));
        
        // Get optimized route using OSRM
        const optimizedRoute = await getDetailedOSRMRoute(waypoints);
        
        console.log(`✅ ${driverName} route: ${optimizedRoute.geometry.length} points, ${(optimizedRoute.distance/1000).toFixed(2)}km, ${Math.round(optimizedRoute.duration/60)}min`);
        
        // === DRAW THE DRIVER'S ROUTE WITH UNIQUE COLOR ===
        const routeLine = L.polyline(optimizedRoute.geometry, {
            color: color, // Use driver's unique color
            weight: 5,
            opacity: 0.9,
            lineJoin: 'round',
            lineCap: 'round'
        }).addTo(map);
        
        routeLayers.push(routeLine);
        
        // Enhanced popup with driver info
        routeLine.bindPopup(`
            <div style="font-size: 12px; min-width: 280px;">
                <strong style="color: ${color};">� ${driverName.toUpperCase()} ROUTE</strong><br>
                <strong>📦 Total Stops:</strong> ${optimizedSequence.length}<br>
                <strong>📏 Total Distance:</strong> ${(optimizedRoute.distance/1000).toFixed(2)} km<br>
                <strong>⏱️ Total Time:</strong> ${Math.round(optimizedRoute.duration/60)} minutes<br>
                <strong>🎯 Route Type:</strong> No depot return - Direct delivery path<br>
                <strong>🎨 Route Color:</strong> <span style="color: ${color}; font-weight: bold;">${driverName}</span><br>
                <strong>📍 Sequence:</strong> ${optimizedSequence.map(loc => loc.id).join(' → ')}
            </div>
        `);
        
        console.log('🎨 Drew optimized delivery route');
        
    } catch (error) {
        console.error('❌ Failed to create optimized route:', error);
        
        // Fallback: draw straight lines with driver color
        const fallbackCoords = optimizedSequence.map(loc => [loc.lat, loc.lon]);
        const fallbackLine = L.polyline(fallbackCoords, {
            color: color, // Use driver's color for fallback too
            weight: 4,
            opacity: 0.8,
            dashArray: '8, 4'
        }).addTo(map);
        
        routeLayers.push(fallbackLine);
        console.log(`⚠️ Drew fallback route for ${driverName} with straight lines`);
    }
    
    // === ADD DELIVERY TIME MARKERS ===
    let cumulativeTime = 0;
    const baseStartTime = new Date(); // Use current time instead of hardcoded 9 AM
    
    optimizedSequence.forEach((location, index) => {
        // Calculate more realistic travel time based on distance if backend time not available
        let travelTime = 0;
        if (index > 0) {
            const prevLocation = optimizedSequence[index - 1];
            const distanceKm = calculateHaversineDistance(prevLocation, location);
            // Use realistic urban speed: ~4-6 minutes per km
            travelTime = Math.max(2, Math.round(distanceKm * 5)); // 5 minutes per km, minimum 2 minutes
        }
        
        // Determine if this is a store (pickup) or customer (delivery) based on actual data
        // Check multiple ways to identify store vs customer
        const isStore = location.location_type === 'store' || 
                       location.action === 'Pickup' ||
                       (location.routeIndex !== undefined && location.originalIndex !== undefined && 
                        location.originalIndex % 2 === 1); // Original odd indices were stores
        const serviceTime = isStore ? 5 : 3; // 5 min pickup, 3 min delivery
        
        cumulativeTime += travelTime;
        const arrivalTime = new Date(baseStartTime.getTime() + cumulativeTime * 60000);
        const departureTime = new Date(arrivalTime.getTime() + serviceTime * 60000);
        
        console.log(`🕐 DEBUG MAP: ${location.id} - travel: ${travelTime}min, arrival: ${arrivalTime.toLocaleTimeString()}, departure: ${departureTime.toLocaleTimeString()}`);
        
        // Update cumulative time for next stop
        cumulativeTime += serviceTime;
        
        // Use driver's color for all markers with different shades for store/customer
        let markerColor = isStore ? color : color;
        let markerIcon = isStore ? '🏪' : '📦';
        let actionText = isStore ? 'Pickup' : 'Delivery';
        
        // Create enhanced marker with time info
        const timeMarkerIcon = L.divIcon({
            html: `
                <div style="
                    background: ${markerColor}; 
                    color: white; 
                    border-radius: 50%; 
                    width: 40px; 
                    height: 40px; 
                    display: flex; 
                    align-items: center; 
                    justify-content: center; 
                    font-size: 16px; 
                    font-weight: bold; 
                    border: 3px solid white; 
                    box-shadow: 0 3px 10px rgba(0,0,0,0.3);
                    position: relative;
                ">
                    ${index + 1}
                </div>
                <div style="
                    position: absolute; 
                    top: -35px; 
                    left: 50%; 
                    transform: translateX(-50%); 
                    background: rgba(0,0,0,0.9); 
                    color: white; 
                    padding: 6px 10px; 
                    border-radius: 6px; 
                    font-size: 11px; 
                    white-space: nowrap;
                    font-weight: bold;
                ">
                    ${arrivalTime.toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}
                </div>
                <div style="
                    position: absolute; 
                    top: 45px; 
                    left: 50%; 
                    transform: translateX(-50%); 
                    background: ${markerColor}; 
                    color: white; 
                    padding: 3px 6px; 
                    border-radius: 4px; 
                    font-size: 9px; 
                    white-space: nowrap;
                ">
                    ${location.action || actionText}
                </div>
            `,
            iconSize: [40, 40],
            iconAnchor: [20, 20]
        });
        
        const marker = L.marker([location.lat, location.lon], { 
            icon: timeMarkerIcon,
            zIndexOffset: 1000 + index
        }).addTo(map);
        
        // Enhanced popup with driver and delivery details
        marker.bindPopup(`
            <div style="font-size: 13px; min-width: 220px;">
                <strong style="color: ${color};">${markerIcon} ${driverName} - Stop ${index + 1}: ${location.id}</strong><br>
                <hr style="margin: 8px 0;">
                <strong>🚗 Driver:</strong> <span style="color: ${color}; font-weight: bold;">${driverName}</span><br>
                <strong>🕐 Arrival Time:</strong> ${arrivalTime.toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}<br>
                <strong>🚪 ${location.action || actionText} Time:</strong> ${serviceTime} minutes<br>
                <strong>🕑 Departure:</strong> ${departureTime.toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}<br>
                <strong>📍 Type:</strong> ${location.type.toUpperCase()}<br>
                <strong>🗺️ Coordinates:</strong> ${location.lat.toFixed(4)}, ${location.lon.toFixed(4)}<br>
                <strong>📊 Progress:</strong> ${index + 1} of ${optimizedSequence.length} stops<br>
                ${index > 0 ? `<strong>🚗 Travel from previous:</strong> ${travelTime} min` : '<strong>🏁 Starting point</strong>'}
            </div>
        `);
        
        markerLayers.push(marker);
    });
    
    // === ADD ROUTE SUMMARY INFO ===
    const totalDeliveryTime = cumulativeTime;
    const endTime = new Date(baseStartTime.getTime() + totalDeliveryTime * 60000);
    
    // Add summary marker at the last location
    if (optimizedSequence.length > 0) {
        const lastLocation = optimizedSequence[optimizedSequence.length - 1];
        
        const summaryIcon = L.divIcon({
            html: `
                <div style="
                    background: #8b5cf6; 
                    color: white; 
                    border-radius: 8px; 
                    padding: 8px 12px; 
                    font-size: 12px; 
                    font-weight: bold; 
                    border: 2px solid white; 
                    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                    white-space: nowrap;
                ">
                    ✅ Route Complete<br>
                    🕐 ${endTime.toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}
                </div>
            `,
            iconSize: [120, 40],
            iconAnchor: [60, 20]
        });
        
        const summaryMarker = L.marker([lastLocation.lat + 0.002, lastLocation.lon + 0.002], { 
            icon: summaryIcon,
            zIndexOffset: 2000
        }).addTo(map);
        
        summaryMarker.bindPopup(`
            <div style="font-size: 13px; min-width: 250px;">
                <strong>📊 DELIVERY ROUTE SUMMARY</strong><br>
                <hr style="margin: 8px 0;">
                <strong>🏁 Start Time:</strong> ${baseStartTime.toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}<br>
                <strong>🏆 End Time:</strong> ${endTime.toLocaleTimeString('en-US', {hour: '2-digit', minute: '2-digit'})}<br>
                <strong>⏱️ Total Duration:</strong> ${totalDeliveryTime} minutes<br>
                <strong>📦 Total Stops:</strong> ${optimizedSequence.length}<br>
                <strong>🚚 Route Type:</strong> Optimized delivery path<br>
                <strong>💡 Benefits:</strong> No depot return, time-optimized sequence
            </div>
        `);
        
        markerLayers.push(summaryMarker);
    }
    
    // === FIT MAP TO SHOW THE COMPLETE ROUTE ===
    if (routeLayers.length > 0 || markerLayers.length > 0) {
        const group = new L.featureGroup([...routeLayers, ...markerLayers]);
        map.fitBounds(group.getBounds().pad(0.08));
    }
    
    console.log('✅ Enhanced delivery route visualization completed with times');
    console.log(`📊 Route Summary: ${optimizedSequence.length} stops, ${totalDeliveryTime} minutes total`);
}

// === ADD THIS OPTIMIZATION FUNCTION ===
// ===================================
// REAL ROAD ROUTING FUNCTIONS
// ===================================

async function createRoadFollowingRoute(locations, routeIndex, route, color) {
    console.log(`🛣️ Creating road-following route for Route ${routeIndex + 1}`);
    
    if (!locations || locations.length < 2) {
        console.warn('Not enough locations for routing');
        return;
    }
    
    try {
        // Create waypoints for OSRM
        const waypoints = locations.map(loc => ({
            lat: parseFloat(loc.lat),
            lon: parseFloat(loc.lon),
            id: loc.id
        })).filter(wp => !isNaN(wp.lat) && !isNaN(wp.lon));
        
        if (waypoints.length < 2) {
            console.warn('Not enough valid waypoints for routing');
            return;
        }
        
        console.log(`📍 Processing ${waypoints.length} waypoints for Route ${routeIndex + 1}`);
        
        // Get route from OSRM
        const osrmRoute = await getOSRMRoute(waypoints);
        
        if (osrmRoute && osrmRoute.geometry && osrmRoute.geometry.length > 0) {
            // Create polyline with real road geometry
            const routeLine = L.polyline(osrmRoute.geometry, {
                color: color,
                weight: 5,
                opacity: 0.8,
                lineJoin: 'round',
                lineCap: 'round'
            }).addTo(map);
            
            // Add popup with route information
            const distance = osrmRoute.distance ? (osrmRoute.distance / 1000).toFixed(1) : (route.total_distance_km || 'N/A');
            const duration = osrmRoute.duration ? Math.round(osrmRoute.duration / 60) : (route.total_time_minutes || 'N/A');
            
            routeLine.bindPopup(`
                <div style="font-size: 14px;">
                    <b>🚗 Route ${routeIndex + 1} - Real Road Path</b><br>
                    <strong>Stops:</strong> ${locations.length}<br>
                    <strong>Distance:</strong> ${distance} km<br>
                    <strong>Time:</strong> ${duration} min<br>
                    <strong>Waypoints:</strong> ${waypoints.length}<br>
                    <strong>Road Points:</strong> ${osrmRoute.geometry.length}
                </div>
            `);
            
            routeLayers.push(routeLine);
            console.log(`✅ Added REAL road route with ${osrmRoute.geometry.length} road points`);
            
        } else {
            console.warn('OSRM failed, falling back to straight lines');
            createFallbackRoute(waypoints, routeIndex, route, color);
        }
        
    } catch (error) {
        console.error('Road routing error:', error);
        console.warn('Falling back to straight line route');
        createFallbackRoute(locations.map(loc => ({lat: parseFloat(loc.lat), lon: parseFloat(loc.lon), id: loc.id})), routeIndex, route, color);
    }
}

async function getOSRMRoute(waypoints) {
    try {
        // Create coordinate string for OSRM API
        const coordinates = waypoints.map(wp => `${wp.lon},${wp.lat}`).join(';');
        
        // Use public OSRM server
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=polyline&steps=false`;
        
        console.log(`🌐 Fetching route from OSRM: ${waypoints.length} waypoints`);
        
        const response = await fetch(osrmUrl);
        
        if (!response.ok) {
            throw new Error(`OSRM API error: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
            throw new Error('No route found by OSRM');
        }
        
        const route = data.routes[0];
        
        // Decode polyline geometry
        const geometry = decodePolyline(route.geometry);
        
        return {
            geometry: geometry,
            distance: route.distance,
            duration: route.duration
        };
        
    } catch (error) {
        console.error('OSRM routing error:', error);
        return null;
    }
}

// Polyline decoding function (Google's polyline algorithm)
function decodePolyline(encoded) {
    const coordinates = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    
    while (index < encoded.length) {
        let shift = 0;
        let result = 0;
        let byte;
        
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        
        const deltaLat = ((result & 1) ? ~(result >> 1) : (result >> 1));
        lat += deltaLat;
        
        shift = 0;
        result = 0;
        
        do {
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);
        
        const deltaLng = ((result & 1) ? ~(result >> 1) : (result >> 1));
        lng += deltaLng;
        
        coordinates.push([lat / 1e5, lng / 1e5]);
    }
    
    return coordinates;
}

function createFallbackRoute(waypoints, routeIndex, route, color) {
    const coords = waypoints.map(wp => [wp.lat, wp.lon]);
    
    const line = L.polyline(coords, {
        color: color,
        weight: 4,
        opacity: 0.6,
        dashArray: '8, 4'
    }).addTo(map);
    
    line.bindPopup(`
        <b>Route ${routeIndex + 1} (Straight Line)</b><br>
        Stops: ${waypoints.length}<br>
        Note: Road routing unavailable
    `);
    
    routeLayers.push(line);
}

function optimizeLocationSequence(locations) {
    console.log('🎯 Optimizing location sequence using nearest neighbor algorithm');
    
    if (locations.length <= 2) {
        return locations;
    }
    
    // Simple nearest neighbor TSP approximation
    const optimized = [];
    const remaining = [...locations];
    
    // Start with the first location (could be depot or first store)
    let current = remaining.shift();
    optimized.push(current);
    
    // Greedy nearest neighbor
    while (remaining.length > 0) {
        let nearestIndex = 0;
        let nearestDistance = Infinity;
        
        for (let i = 0; i < remaining.length; i++) {
            const distance = calculateHaversineDistance(current, remaining[i]);
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearestIndex = i;
            }
        }
        
        current = remaining.splice(nearestIndex, 1)[0];
        optimized.push(current);
    }
    
    console.log('🎯 Optimization complete. Distance savings estimated.');
    return optimized;
}

// === ADD DISTANCE CALCULATION HELPER ===
function calculateHaversineDistance(loc1, loc2) {
    const R = 6371; // Earth's radius in km
    const dLat = (loc2.lat - loc1.lat) * Math.PI / 180;
    const dLon = (loc2.lon - loc1.lon) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(loc1.lat * Math.PI / 180) * Math.cos(loc2.lat * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}


// === ADD THIS HELPER FUNCTION ===
async function getDetailedOSRMRoute(waypoints) {
    console.log('🔥 getDetailedOSRMRoute called with:', waypoints);
    
    // Build coordinates string: lon,lat;lon,lat
    const coordinates = waypoints.map(wp => `${wp.lon},${wp.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true`;
    
    console.log('🌐 OSRM URL:', url);
    
    const response = await fetch(url);
    
    if (!response.ok) {
        throw new Error(`OSRM HTTP ${response.status}: ${response.statusText}`);
    }
    
    const data = await response.json();
    
    if (data.code !== 'Ok') {
        throw new Error(`OSRM Error: ${data.code} - ${data.message}`);
    }
    
    const route = data.routes[0];
    const geometry = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);
    
    console.log(`✅ OSRM returned ${geometry.length} detailed points`);
    
    return {
        geometry: geometry,
        distance: route.distance,
        duration: route.duration
    };
}


// === ADD THIS OSRM FUNCTION TO dashboard.js ===
// === FIXED OSRM FUNCTION WITH PROPER ERROR HANDLING ===
async function getOSRMRoute(waypoints, profile = 'driving') {
    console.log('🔥 DEBUG getOSRMRoute called with:', waypoints);
    
    // Validate waypoints
    if (!waypoints || waypoints.length < 2) {
        throw new Error('Need at least 2 waypoints for routing');
    }
    
    // Build coordinates string: lon,lat;lon,lat
    const coordinates = waypoints.map(wp => {
        // Handle different waypoint formats
        let lat, lon;
        if (wp.lat !== undefined && wp.lon !== undefined) {
            lat = wp.lat;
            lon = wp.lon;
        } else if (Array.isArray(wp) && wp.length >= 2) {
            lat = wp[0];
            lon = wp[1];
        } else {
            console.error('Invalid waypoint format:', wp);
            throw new Error('Invalid waypoint format');
        }
        
        // Validate coordinates
        if (isNaN(lat) || isNaN(lon)) {
            throw new Error(`Invalid coordinates: ${lat}, ${lon}`);
        }
        
        return `${lon},${lat}`;
    }).join(';');
    
    console.log('📍 OSRM Coordinates string:', coordinates);
    
    // Build OSRM URL with maximum detail
    const url = `https://router.project-osrm.org/route/v1/${profile}/${coordinates}?overview=full&geometries=geojson&steps=true&annotations=true`;
    
    console.log('🌐 OSRM Request URL:', url);
    
    try {
        const response = await fetch(url);
        console.log('📡 OSRM Response status:', response.status);
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('❌ OSRM HTTP Error:', response.status, errorText);
            throw new Error(`OSRM API HTTP error: ${response.status} - ${errorText}`);
        }
        
        const data = await response.json();
        console.log('📦 OSRM Full Response:', data);
        
        if (data.code !== 'Ok') {
            console.error('❌ OSRM Routing Error:', data.code, data.message);
            throw new Error(`OSRM routing failed: ${data.message || data.code}`);
        }
        
        if (!data.routes || data.routes.length === 0) {
            console.error('❌ No routes returned by OSRM');
            throw new Error('No routes found by OSRM');
        }
        
        const route = data.routes[0];
        
        if (!route.geometry || !route.geometry.coordinates) {
            console.error('❌ No geometry in OSRM route');
            throw new Error('No route geometry returned by OSRM');
        }
        
        // Convert coordinates to [lat, lon] format for Leaflet
        const geometry = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);
        
        console.log(`✅ OSRM SUCCESS: Got ${geometry.length} detailed route points`);
        console.log('📍 First 3 points:', geometry.slice(0, 3));
        console.log('📍 Last 3 points:', geometry.slice(-3));
        console.log('📏 Distance:', (route.distance / 1000).toFixed(2), 'km');
        console.log('⏱️ Duration:', Math.round(route.duration / 60), 'minutes');
        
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



function visualizeComparison(data) {
    clearMapLayers();
    
    // Show optimized routes (default)
    if (document.getElementById('show-optimized').checked) {
        visualizeRoutesComparison(data.optimized_routes.routes, '#10b981', 'Optimized');
    }
    
    // Show unoptimized routes
    if (document.getElementById('show-unoptimized').checked) {
        visualizeRoutesComparison(data.unoptimized_routes.routes, '#ef4444', 'Unoptimized', true);
    }
}

function visualizeRoutesComparison(routes, color, label, isDashed = false) {
    routes.forEach((route, routeIndex) => {
        const routeCoords = [];
        
        route.locations.forEach((location, locIndex) => {
            const lat = Number(location.lat);
            const lon = Number(location.lon);
            if (isNaN(lat) || isNaN(lon)) {
                console.warn('Skipping invalid coordinate in comparison visualization:', location);
                return;
            }
            routeCoords.push([lat, lon]);

            // Add markers only if enabled and not drawing dashed (unoptimized may be dashed but markers still allowed)
            if (document.getElementById('show-markers') && document.getElementById('show-markers').checked) {
                let markerType = 'default';
                if (String(location.id).toLowerCase().includes('depot')) markerType = 'depot';
                else if (String(location.id).toLowerCase().includes('store')) markerType = 'store';
                else if (String(location.id).toLowerCase().includes('customer')) markerType = 'customer';

                addLocationMarker(lat, lon, `${location.id} (${label} - Rider ${routeIndex + 1})`, markerType);
            }
        });
        
        // Draw route line
        if (routeCoords.length > 1) {
            const routeLine = L.polyline(routeCoords, {
                color: color,
                weight: isDashed ? 3 : 4,
                opacity: isDashed ? 0.6 : 0.8,
                dashArray: isDashed ? '10, 10' : null
            }).addTo(map);
            
            routeLayers.push(routeLine);
        }
    });
    
    // Fit map to show all routes
    if (routeLayers.length > 0) {
        const group = new L.featureGroup(routeLayers);
        map.fitBounds(group.getBounds().pad(0.1));
    }
}

function updateMapDisplay() {
    if (optimizedRoutes && unoptimizedRoutes) {
        // Re-visualize comparison based on current toggle states
        clearMapLayers();

        // Render optimized first (clears map), then overlay unoptimized (no clear)
        if (document.getElementById('show-optimized').checked) {
            visualizeRoutes(optimizedRoutes.routes, 'optimized', true);
        }

        if (document.getElementById('show-unoptimized').checked) {
            visualizeRoutes(unoptimizedRoutes.routes, 'unoptimized', false);
        }
    } else if (optimizedRoutes) {
        // Re-visualize single route
        if (document.getElementById('show-optimized').checked) {
            visualizeRoutes(optimizedRoutes.routes, 'optimized', true);
        } else {
            clearMapLayers();
        }
    }
}

// ===================================
// SAMPLE DATA & UTILITIES
// ===================================

function loadSampleData() {
    // Clear existing orders
    const container = document.getElementById('orders-container');
    container.innerHTML = '';
    
    // Sample Pune locations with proper coordinates
    const sampleOrders = [
        {
            store: { address: 'Baner', lat: 18.5592, lon: 73.7797 },
            customer: { address: 'Balewadi', lat: 18.5717, lon: 73.7562 }
        },
        {
            store: { address: 'Koregaon Park', lat: 18.5362, lon: 73.8958 },
            customer: { address: 'Viman Nagar', lat: 18.5675, lon: 73.9144 }
        },
        {
            store: { address: 'FC Road', lat: 18.5223, lon: 73.8383 },
            customer: { address: 'Kothrud', lat: 18.5033, lon: 73.8077 }
        }
    ];
    
    // Add orders sequentially to ensure DOM is ready
    sampleOrders.forEach((order, index) => {
        setTimeout(() => {
            addOrder();
            
            // Wait a bit more for the DOM to update
            setTimeout(() => {
                const orderCards = document.querySelectorAll('.order-card');
                const currentCard = orderCards[index];
                
                if (currentCard) {
                    // Fill store data
                    const storeAddr = currentCard.querySelector('[data-role="store-address"]');
                    const storeLat = currentCard.querySelector('[data-role="store-lat"]');
                    const storeLon = currentCard.querySelector('[data-role="store-lon"]');
                    
                    // Fill customer data
                    const customerAddr = currentCard.querySelector('[data-role="customer-address"]');
                    const customerLat = currentCard.querySelector('[data-role="customer-lat"]');
                    const customerLon = currentCard.querySelector('[data-role="customer-lon"]');
                    
                    if (storeAddr && storeLat && storeLon && customerAddr && customerLat && customerLon) {
                        storeAddr.value = order.store.address;
                        storeLat.value = order.store.lat;
                        storeLon.value = order.store.lon;
                        
                        customerAddr.value = order.customer.address;
                        customerLat.value = order.customer.lat;
                        customerLon.value = order.customer.lon;
                    } else {
                        console.error(`Missing input elements in order card ${index + 1}`);
                    }
                } else {
                    console.error(`Order card ${index + 1} not found`);
                }
            }, 50);
        }, index * 100);
    });
    
    // Show notification after all orders are loaded
    setTimeout(() => {
        showNotification('Sample data loaded successfully!', 'success');
        console.log('Sample data loading completed');
    }, sampleOrders.length * 100 + 200);
}

function clearAll() {
    // Clear orders
    document.getElementById('orders-container').innerHTML = '';
    
    // Clear results
    document.getElementById('results-container').innerHTML = `
        <div style="text-align: center; color: #6b7280; padding: 40px 20px;">
            <i class="fas fa-route" style="font-size: 48px; margin-bottom: 16px; opacity: 0.3;"></i>
            <p>No routes planned yet. Add orders and click "Optimize Routes" to get started!</p>
        </div>
    `;
    
    // Clear geocoding results
    document.getElementById('geocode-result').innerHTML = '';
    document.getElementById('address-search').value = '';
    
    // Clear map
    clearMapLayers();
    
    // Hide performance metrics
    document.getElementById('performance-metrics').style.display = 'none';
    
    // Reset route data
    optimizedRoutes = null;
    unoptimizedRoutes = null;
    
    // Reset map view to Pune
    map.setView([18.5204, 73.8567], 12);
    
    showNotification('All data cleared', 'info');
}

async function trainModel() {
    const statusElement = document.getElementById('model-status');
    setLoading(true);
    
    try {
        statusElement.innerHTML = `
            <div class="loading">
                <div class="spinner"></div>
                <span>Training ML model...</span>
            </div>
        `;
        
        const response = await fetch(`${API_BASE}/train`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.detail || `HTTP ${response.status}: ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('Training response:', data);
        
        if (data.status === 'success') {
            statusElement.innerHTML = `
                <div class="status-indicator status-success">
                    <i class="fas fa-check-circle"></i>
                    <span>Model trained successfully! Accuracy: ${data.accuracy || 'N/A'}</span>
                </div>
            `;
            showNotification('ML model trained successfully!', 'success');
        } else {
            throw new Error(data.error || data.message || 'Training failed');
        }
    } catch (error) {
        console.error('Training error:', error);
        statusElement.innerHTML = `
            <div class="status-indicator status-error">
                <i class="fas fa-exclamation-circle"></i>
                <span>Training failed: ${error.message}</span>
            </div>
        `;
        showNotification(`Model training failed: ${error.message}`, 'error');
    }
    
    setLoading(false);
}

async function loadModelStatus() {
    try {
        const response = await fetch(`${API_BASE}/metrics`);
        const data = await response.json();
        
        document.getElementById('model-status').innerHTML = `
            <div class="status-indicator status-info">
                <i class="fas fa-info-circle"></i>
                <span>Model Status: Ready | Data files: ${data.csv_files?.length || 0}</span>
            </div>
        `;
    } catch (error) {
        console.error('Error loading model status:', error);
        document.getElementById('model-status').innerHTML = `
            <div class="status-indicator status-warning">
                <i class="fas fa-exclamation-triangle"></i>
                <span>Model Status: Unknown</span>
            </div>
        `;
    }
}



// === ADD THIS TEST FUNCTION FOR DEBUGGING ===
async function testOSRMDirectly() {
    console.log('🧪 Testing OSRM with Pune coordinates...');
    
    try {
        const testWaypoints = [
            { lat: 18.5592, lon: 73.7797 }, // Baner
            { lat: 18.5033, lon: 73.8077 }  // Kothrud
        ];
        
        console.log('🎯 Test waypoints:', testWaypoints);
        
        const route = await getOSRMRoute(testWaypoints);
        
        console.log('🎉 OSRM Test SUCCESS!');
        console.log('📊 Route details:');
        console.log('  - Points:', route.geometry.length);
        console.log('  - Distance:', (route.distance/1000).toFixed(2), 'km');
        console.log('  - Duration:', Math.round(route.duration/60), 'min');
        
        // Draw test route on map in RED
        if (map && route.geometry.length > 1) {
            const testLine = L.polyline(route.geometry, {
                color: 'red',
                weight: 8,
                opacity: 1.0
            }).addTo(map);
            
            routeLayers.push(testLine);
            
            map.fitBounds(testLine.getBounds());
            
            testLine.bindPopup(`
                <b>🧪 OSRM TEST ROUTE</b><br>
                Points: ${route.geometry.length}<br>
                Distance: ${(route.distance/1000).toFixed(2)} km<br>
                Duration: ${Math.round(route.duration/60)} min
            `);
            
            console.log('🗺️ Test route drawn on map in RED');
        }
        
        return route;
        
    } catch (error) {
        console.error('🚨 OSRM Test FAILED:', error);
        throw error;
    }
}

// Make it available globally for console testing
window.testOSRMDirectly = testOSRMDirectly;

// ===================================
// ENHANCED ROUTE DETAILS DISPLAY
// ===================================

function displayDetailedRouteInformation(data) {
    console.log('📊 displayDetailedRouteInformation called with data:', data);
    
    const routeDetailsContainer = document.getElementById('route-details-container');
    
    if (!routeDetailsContainer) {
        console.error('❌ route-details-container element not found!');
        return;
    }
    
    console.log('✅ Found route-details-container element');
    
    if (!data || !data.routes || data.routes.length === 0) {
        console.log('❌ No routes data available');
        routeDetailsContainer.innerHTML = `
            <div style="text-align: center; color: #6b7280; padding: 40px 20px;">
                <i class="fas fa-truck" style="font-size: 48px; margin-bottom: 16px; opacity: 0.3;"></i>
                <p>Route details will appear here after optimization. See each driver's delivery sequence, distances, and timings!</p>
            </div>
        `;
        return;
    }
    
    console.log(`✅ Processing ${data.routes.length} routes for detailed display`);
    
    // Display detailed route cards with actual data
    let html = '<div class="route-cards">';
    
    data.routes.forEach((route, index) => {
        const locations = route.locations || [];
        const totalStops = locations.length;
        const totalDistance = route.total_distance_km || route.total_distance || 0;
        const totalTime = route.total_time || route.total_time_minutes || 0;
        
        // Create delivery sequence
        let deliverySequence = '';
        let stopNumber = 1;
        locations.forEach((location, locIndex) => {
            const isStore = location.id && location.id.includes('store');
            const icon = isStore ? '🏪' : '📦';
            const type = isStore ? 'Pickup' : 'Delivery';
            const arrivalTime = location.arrival_time_sec ? Math.round(location.arrival_time_sec / 60) : stopNumber * 10;
            
            deliverySequence += `
                <div class="delivery-step">
                    <div class="step-number">${stopNumber}</div>
                    <div class="step-info">
                        <div class="step-title">${icon} ${location.id}</div>
                        <div class="step-details">${type} • ETA: ${arrivalTime}min</div>
                        ${location.leg_distance_km ? `<div class="step-distance">Distance to next: ${location.leg_distance_km}km</div>` : ''}
                    </div>
                </div>
            `;
            stopNumber++;
        });
        
        html += `
            <div class="route-card">
                <div class="driver-header">
                    <div class="driver-info">
                        <div class="driver-avatar">D${index + 1}</div>
                        <div class="driver-details">
                            <h3>Driver ${index + 1}</h3>
                            <p>Route Efficiency: Good</p>
                        </div>
                    </div>
                    <div class="route-stats">
                        <div class="stat">
                            <span class="stat-value">${totalStops}</span>
                            <span class="stat-label">Stops</span>
                        </div>
                        <div class="stat">
                            <span class="stat-value">${totalDistance.toFixed(1)}</span>
                            <span class="stat-label">km</span>
                        </div>
                        <div class="stat">
                            <span class="stat-value">${totalTime.toFixed(0)}</span>
                            <span class="stat-label">min</span>
                        </div>
                    </div>
                </div>
                
                <div class="delivery-timeline">
                    <h4>🚚 Delivery Sequence</h4>
                    <div class="timeline">
                        ${deliverySequence}
                    </div>
                </div>
                
                <div class="route-metrics">
                    <div class="metric">
                        <span class="metric-label">Average Speed</span>
                        <span class="metric-value">${totalDistance > 0 && totalTime > 0 ? (totalDistance / (totalTime/60)).toFixed(1) : '0'} km/h</span>
                    </div>
                    <div class="metric">
                        <span class="metric-label">Estimated Completion</span>
                        <span class="metric-value">${totalTime.toFixed(0)} minutes</span>
                    </div>
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    
    console.log('🎨 Setting innerHTML for route-details-container');
    routeDetailsContainer.innerHTML = html;
    console.log('✅ displayDetailedRouteInformation completed successfully');
}

function displayRouteCards(routes, container) {
    let html = '<div class="route-cards">';
    
    routes.forEach((route, index) => {
        const driverInfo = route.driver_info || { name: `Driver ${index + 1}`, id: `driver_${index + 1}`, efficiency_score: 1.0 };
        const routeSummary = route.route_summary || { total_stops: 0, total_distance_km: 0, total_time_hours: 0, delivery_order: [] };
        const routeSequence = route.route_sequence || [];
        
        const efficiencyClass = driverInfo.efficiency_score >= 1.1 ? 'high' : 
                               driverInfo.efficiency_score >= 0.9 ? 'medium' : 'low';
        
        html += `
            <div class="route-card">
                <div class="driver-header">
                    <div class="driver-info">
                        <div class="driver-avatar">${driverInfo.name.charAt(0)}</div>
                        <div class="driver-details">
                            <h4>${driverInfo.name}</h4>
                            <p>ID: ${driverInfo.id}</p>
                        </div>
                    </div>
                    <div class="efficiency-badge ${efficiencyClass}">
                        ${(driverInfo.efficiency_score * 100).toFixed(0)}% Efficient
                    </div>
                </div>
                
                <div class="route-summary">
                    <div class="summary-item">
                        <span class="value">${routeSummary.total_stops || 0}</span>
                        <span class="label">Stops</span>
                    </div>
                    <div class="summary-item">  
                        <span class="value">${routeSummary.total_distance_km?.toFixed(1) || '0.0'}</span>
                        <span class="label">Distance (km)</span>
                    </div>
                    <div class="summary-item">
                        <span class="value">${routeSummary.total_time_hours?.toFixed(1) || '0.0'}</span>
                        <span class="label">Time (hrs)</span>
                    </div>
                    <div class="summary-item">
                        <span class="value">${routeSummary.delivery_order?.length || 0}</span>
                        <span class="label">Deliveries</span>
                    </div>
                </div>
                
                <div class="delivery-sequence">
                    <h5><i class="fas fa-route"></i> Delivery Sequence</h5>
                    <div class="sequence-timeline">
                        ${generateSequenceTimeline(routeSequence)}
                    </div>
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    container.innerHTML = html;
}

function generateSequenceTimeline(routeSequence) {
    if (!routeSequence || routeSequence.length === 0) {
        return '<p style="color: #6b7280; font-size: 12px;">No sequence data available</p>';
    }
    
    let html = '';
    
    routeSequence.forEach((stop, index) => {
        const location = stop.location || {};
        const stopClass = stop.stop_type === 'depot' ? 'depot' : 
                         stop.stop_type === 'customer' ? 'customer' : 'store';
        
        const arrivalTime = formatTime(stop.arrival_time || 0);
        
        html += `
            <div class="sequence-item ${stopClass}">
                <div class="sequence-content">
                    <div class="sequence-header">
                        <span class="stop-info">${location.id || 'Unknown Location'}</span>
                        <span class="stop-type">${stop.stop_type || 'stop'}</span>
                    </div>
                    <div class="sequence-details">
                        <div>
                            <i class="fas fa-clock"></i> 
                            Arrival: ${arrivalTime}
                        </div>
                        <div>
                            <i class="fas fa-route"></i> 
                            ${stop.leg_distance_km?.toFixed(1) || '0.0'} km
                        </div>
                        <div>
                            <i class="fas fa-hourglass-half"></i> 
                            ${stop.leg_time_minutes?.toFixed(0) || '0'} min
                        </div>
                        <div>
                            <i class="fas fa-map-marker-alt"></i> 
                            Total: ${stop.cumulative_distance_km?.toFixed(1) || '0.0'} km
                        </div>
                    </div>
                </div>
            </div>
        `;
    });
    
    return html;
}

function displayMLInsights(insights, optimizationSummary, container) {
    console.log('🧠 Displaying ML insights:', insights, optimizationSummary);
    
    let html = `
        <div class="ml-insights">
            <h5><i class="fas fa-brain"></i> Optimization Summary</h5>
            <div class="insight-item">
                <strong>Method:</strong> ${optimizationSummary.method_used || 'Standard'}
            </div>
            <div class="insight-item">
                <strong>Efficiency Score:</strong> ${optimizationSummary.optimization_score?.toFixed(2) || 'N/A'} deliveries/hour
            </div>
            <div class="insight-item">
                <strong>Vehicle Utilization:</strong> ${optimizationSummary.num_vehicles_used || 0} vehicles for ${optimizationSummary.total_deliveries || 0} deliveries
            </div>
        </div>
    `;
    
    if (insights.optimization_suggestions && insights.optimization_suggestions.length > 0) {
        html += `
            <div class="ml-insights" style="background: linear-gradient(135deg, #dbeafe 0%, #3b82f6 100%);">
                <h5><i class="fas fa-lightbulb"></i> Optimization Suggestions</h5>
        `;
        
        insights.optimization_suggestions.forEach(suggestion => {
            const priorityIcon = suggestion.priority === 'high' ? 'fas fa-exclamation-triangle' : 'fas fa-info-circle';
            html += `
                <div class="insight-item">
                    <i class="${priorityIcon}"></i>
                    <strong>${suggestion.driver}:</strong> ${suggestion.suggestion}
                </div>
            `;
        });
        
        html += '</div>';
    }
    
    if (insights.route_efficiency_analysis && insights.route_efficiency_analysis.length > 0) {
        html += `
            <div class="ml-insights" style="background: linear-gradient(135deg, #fecaca 0%, #dc2626 100%);">
                <h5><i class="fas fa-traffic-light"></i> Traffic Analysis</h5>
        `;
        
        insights.route_efficiency_analysis.forEach(analysis => {
            html += `
                <div class="insight-item">
                    <strong>${analysis.driver}:</strong> High traffic on ${analysis.high_traffic_segments?.join(', ') || 'some segments'}
                </div>
                <div class="insight-item">
                    ${analysis.recommendation}
                </div>
            `;
        });
        
        html += '</div>';
    }
    
    if (insights.potential_improvements && insights.potential_improvements.length > 0) {
        html += `
            <div class="ml-insights" style="background: linear-gradient(135deg, #d1fae5 0%, #10b981 100%);">
                <h5><i class="fas fa-chart-line"></i> Potential Improvements</h5>
        `;
        
        insights.potential_improvements.forEach(improvement => {
            html += `
                <div class="insight-item">
                    <strong>${improvement.type}:</strong> ${improvement.description}
                </div>
                <div class="insight-item">
                    <i class="fas fa-arrow-right"></i> ${improvement.action}
                </div>
            `;
        });
        
        html += '</div>';
    }
    
    if (insights.ml_confidence) {
        html += `
            <div class="ml-insights" style="background: linear-gradient(135deg, #f3e8ff 0%, #8b5cf6 100%);">
                <h5><i class="fas fa-certificate"></i> AI Confidence</h5>
                <div class="insight-item">
                    Machine Learning confidence: ${(insights.ml_confidence * 100).toFixed(0)}%
                </div>
            </div>
        `;
    }
    
    container.innerHTML = html;
}

function formatTime(seconds) {
    if (!seconds || seconds === 0) return '00:00';
    
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

// ===================================
// DRIVER PROFILE MANAGEMENT
// ===================================

function toggleDriverProfiles() {
    const checkbox = document.getElementById('use-driver-profiles');
    const container = document.getElementById('driver-profiles-container');
    const numRiders = parseInt(document.getElementById('num-riders').value) || 2;
    
    if (checkbox.checked) {
        container.style.display = 'block';
        // Initialize driver profiles based on number of riders
        initializeDriverProfiles(numRiders);
    } else {
        container.style.display = 'none';
    }
}

function initializeDriverProfiles(numRiders) {
    const container = document.getElementById('driver-profiles-list');
    container.innerHTML = '';
    
    for (let i = 0; i < numRiders; i++) {
        addDriverProfile(i + 1);
    }
}

function addDriverProfile(driverNumber) {
    const container = document.getElementById('driver-profiles-list');
    const driverCount = container.children.length + 1;
    const driverNum = driverNumber || driverCount;
    
    const profileHtml = `
        <div class="driver-profile" data-driver="${driverNum}">
            <div style="background: #f8fafc; padding: 12px; border-radius: 8px; margin-bottom: 12px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <h6 style="margin: 0; color: #374151;">Driver ${driverNum}</h6>
                    <button onclick="removeDriverProfile(this)" style="background: none; border: none; color: #dc2626; cursor: pointer;">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
                    <input type="text" placeholder="Driver Name" class="form-control form-control-sm driver-name" 
                           value="Driver ${driverNum}">
                    <select class="form-control form-control-sm driver-efficiency">
                        <option value="1.2">Highly Efficient (120%)</option>
                        <option value="1.0" selected>Average Efficiency (100%)</option>
                        <option value="0.8">Less Efficient (80%)</option>
                    </select>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                    <input type="number" placeholder="Experience (months)" class="form-control form-control-sm driver-experience" 
                           value="12" min="1" max="120">
                    <input type="number" placeholder="Max Orders" class="form-control form-control-sm driver-max-orders" 
                           value="10" min="1" max="20">
                </div>
            </div>
        </div>
    `;
    
    container.insertAdjacentHTML('beforeend', profileHtml);
}

function removeDriverProfile(button) {
    const profile = button.closest('.driver-profile');
    profile.remove();
}

function collectDriverProfiles() {
    const profiles = [];
    const profileElements = document.querySelectorAll('.driver-profile');
    
    profileElements.forEach((element, index) => {
        const name = element.querySelector('.driver-name').value || `Driver ${index + 1}`;
        const efficiency = parseFloat(element.querySelector('.driver-efficiency').value) || 1.0;
        const experience = parseInt(element.querySelector('.driver-experience').value) || 12;
        const maxOrders = parseInt(element.querySelector('.driver-max-orders').value) || 10;
        
        profiles.push({
            driver_id: `driver_${(index + 1).toString().padStart(3, '0')}`,
            name: name,
            efficiency_score: efficiency,
            experience_months: experience,
            preferred_areas: [], // Could be expanded later
            max_orders_per_route: maxOrders
        });
    });
    
    return profiles;
}

// ===================================
// ML MODEL TRAINING FUNCTIONS
// ===================================

async function trainTrafficModel() {
    try {
        setLoading(true);
        showNotification('Training traffic pattern model...', 'info');
        
        const response = await fetch('/train-traffic-model', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await response.json();
        
        if (response.ok) {
            showNotification('Traffic model trained successfully!', 'success');
            console.log('Traffic model features:', data.features);
        } else {
            throw new Error(data.detail || 'Traffic model training failed');
        }
    } catch (error) {
        console.error('Traffic model training error:', error);
        showNotification(`Traffic model training failed: ${error.message}`, 'error');
    } finally {
        setLoading(false);
    }
}

async function trainDriverEfficiency() {
    try {
        setLoading(true);
        showNotification('Training driver efficiency model...', 'info');
        
        const response = await fetch('/train-driver-efficiency', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await response.json();
        
        if (response.ok) {
            showNotification('Driver efficiency model trained successfully!', 'success');
            console.log('Driver efficiency features:', data.features);
        } else {
            throw new Error(data.detail || 'Driver efficiency training failed');
        }
    } catch (error) {
        console.error('Driver efficiency training error:', error);
        showNotification(`Driver efficiency training failed: ${error.message}`, 'error');
    } finally {
        setLoading(false);
    }
}

// ===================================
// ENHANCED ROUTE DETAIL DISPLAY
// ===================================

function displayDetailedRouteInformation(data) {
    const container = document.getElementById('route-details-container');
    
    if (!data || !data.routes || data.routes.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: #6b7280; padding: 40px 20px;">
                <i class="fas fa-truck" style="font-size: 48px; margin-bottom: 16px; opacity: 0.3;"></i>
                <p>No route details available. Please optimize routes first.</p>
            </div>
        `;
        return;
    }
    
    let html = '<div class="route-cards">';
    
    data.routes.forEach((route, index) => {
        if (!route.driver_info || !route.detailed_stops) {
            return; // Skip invalid routes
        }
        
        const driverInfo = route.driver_info;
        const routeSummary = route.route_summary;
        const detailedStops = route.detailed_stops;
        
        html += `
            <div class="route-card">
                <div class="driver-header">
                    <div class="driver-info">
                        <div class="driver-avatar">
                            <i class="fas fa-user"></i>
                        </div>
                        <div class="driver-details">
                            <h4>${driverInfo.driver_name}</h4>
                            <p>ID: ${driverInfo.driver_id}</p>
                            <div class="efficiency-badge" data-score="${driverInfo.efficiency_score}">
                                Efficiency: ${(driverInfo.efficiency_score * 100).toFixed(0)}%
                            </div>
                        </div>
                    </div>
                    <div class="route-status">
                        <span class="status-badge status-active">Active Route</span>
                    </div>
                </div>
                
                <div class="route-summary">
                    <div class="summary-item">
                        <span class="value">${routeSummary.total_stops || 0}</span>
                        <span class="label">Total Stops</span>
                    </div>
                    <div class="summary-item">
                        <span class="value">${routeSummary.total_distance_km || 0}</span>
                        <span class="label">Distance (km)</span>
                    </div>
                    <div class="summary-item">
                        <span class="value">${routeSummary.total_time_hours || 0}</span>
                        <span class="label">Time (hrs)</span>
                    </div>
                    <div class="summary-item">
                        <span class="value">${routeSummary.average_speed_kmh || 0}</span>
                        <span class="label">Avg Speed</span>
                    </div>
                </div>
                
                <div class="delivery-sequence">
                    <h5><i class="fas fa-route"></i> Delivery Sequence</h5>
                    <div class="sequence-timeline">
        `;
        
        detailedStops.forEach((stop, stopIndex) => {
            const isDepot = stop.stop_type === 'depot';
            const isStore = stop.stop_type === 'store';
            const isCustomer = stop.stop_type === 'customer';
            
            let stopIcon = 'fas fa-map-marker-alt';
            let stopColor = '#6b7280';
            
            if (isDepot) {
                stopIcon = 'fas fa-warehouse';
                stopColor = '#3b82f6';
            } else if (isStore) {
                stopIcon = 'fas fa-store';
                stopColor = '#f59e0b';
            } else if (isCustomer) {
                stopIcon = 'fas fa-home';
                stopColor = '#10b981';
            }
            
            html += `
                <div class="timeline-item">
                    <div class="timeline-marker" style="background-color: ${stopColor};">
                        <i class="${stopIcon}"></i>
                    </div>
                    <div class="timeline-content">
                        <div class="stop-header">
                            <h6>${stop.location_id}</h6>
                            <span class="stop-type">${stop.stop_type}</span>
                        </div>
                        <div class="stop-details">
                            <p><i class="fas fa-clock" style="color: #6b7280;"></i> 
                               ${formatTime(stop.arrival_time)}</p>
                            ${stop.distance_from_previous ? 
                                `<p><i class="fas fa-route" style="color: #6b7280;"></i> 
                                 ${stop.distance_from_previous} km from previous</p>` : ''
                            }
                            ${stop.time_from_previous ? 
                                `<p><i class="fas fa-hourglass-half" style="color: #6b7280;"></i> 
                                 ${stop.time_from_previous} min travel</p>` : ''
                            }
                        </div>
                    </div>
                </div>
            `;
        });
        
        html += `
                    </div>
                </div>
            </div>
        `;
    });
    
    html += '</div>';
    container.innerHTML = html;
}

function displayMLInsights(data) {
    console.log('🤖 displayMLInsights called with:', data);
    const container = document.getElementById('ml-insights-container');
    
    if (!container) {
        console.error('ml-insights-container not found');
        return;
    }
    
    if (!data || !data.routes) {
        container.innerHTML = `
            <div style="text-align: center; color: #6b7280; padding: 40px 20px;">
                <i class="fas fa-lightbulb" style="font-size: 48px; margin-bottom: 16px; opacity: 0.3;"></i>
                <p>No AI insights available yet. Optimize routes with ML features enabled to see recommendations!</p>
            </div>
        `;
        return;
    }
    
    // Create simple AI insights based on actual data
    const totalRoutes = data.routes.length;
    const totalDistance = data.routes.reduce((sum, route) => sum + (route.total_distance_km || 0), 0);
    const totalTime = data.routes.reduce((sum, route) => sum + (route.total_time || 0), 0);
    const avgSpeed = totalDistance > 0 && totalTime > 0 ? (totalDistance / (totalTime / 60)) : 0;
    
    container.innerHTML = `
        <div style="padding: 20px; background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%); border-radius: 12px;">
            <h4 style="margin-bottom: 16px; color: #0369a1; display: flex; align-items: center; gap: 8px;">
                <i class="fas fa-brain"></i> 🤖 AI Route Analysis
            </h4>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px;">
                <div style="background: white; padding: 12px; border-radius: 8px; text-align: center;">
                    <div style="font-size: 20px; font-weight: bold; color: #0369a1;">${totalRoutes}</div>
                    <div style="font-size: 12px; color: #6b7280;">Optimized Routes</div>
                </div>
                <div style="background: white; padding: 12px; border-radius: 8px; text-align: center;">
                    <div style="font-size: 20px; font-weight: bold; color: #059669;">${avgSpeed.toFixed(1)}</div>
                    <div style="font-size: 12px; color: #6b7280;">Avg Speed (km/h)</div>
                </div>
            </div>
            
            <div style="background: white; padding: 16px; border-radius: 8px; border-left: 4px solid #0369a1;">
                <h5 style="margin: 0 0 8px 0; color: #1f2937; font-size: 14px;">📊 Optimization Summary</h5>
                <ul style="margin: 0; padding-left: 16px; font-size: 13px; color: #4b5563;">
                    <li>✅ Geographic clustering algorithm applied</li>
                    <li>🚛 ${totalRoutes} drivers assigned efficiently</li>
                    <li>📏 Total fleet distance: ${totalDistance.toFixed(1)} km</li>
                    <li>⏱️ Estimated completion: ${totalTime.toFixed(0)} minutes</li>
                    <li>🎯 Routes optimized for minimal travel time</li>
                </ul>
            </div>
        </div>
    `;
    
    const insights = data.ml_insights;
    let html = '';
    
    // Optimization Insights
    if (insights.optimization_insights && insights.optimization_insights.length > 0) {
        html += `
            <div class="insight-section">
                <h4><i class="fas fa-cogs" style="color: #10b981;"></i> Optimization Insights</h4>
                <div class="insight-list">
        `;
        insights.optimization_insights.forEach(insight => {
            html += `
                <div class="insight-item insight-success">
                    <div class="insight-content">
                        <p>${insight.message}</p>
                        ${insight.efficiency_gain ? `<small>${insight.efficiency_gain}</small>` : ''}
                    </div>
                </div>
            `;
        });
        html += '</div></div>';
    }
    
    // Traffic Predictions
    if (insights.traffic_predictions && insights.traffic_predictions.length > 0) {
        html += `
            <div class="insight-section">
                <h4><i class="fas fa-traffic-light" style="color: #f59e0b;"></i> Traffic Predictions</h4>
                <div class="insight-list">
        `;
        insights.traffic_predictions.forEach(prediction => {
            html += `
                <div class="insight-item insight-warning">
                    <div class="insight-content">
                        <p><strong>Driver ${prediction.vehicle_id + 1}:</strong> ${prediction.message}</p>
                        <small><i class="fas fa-lightbulb"></i> ${prediction.recommendation}</small>
                    </div>
                </div>
            `;
        });
        html += '</div></div>';
    }
    
    // Efficiency Recommendations
    if (insights.efficiency_recommendations && insights.efficiency_recommendations.length > 0) {
        html += `
            <div class="insight-section">
                <h4><i class="fas fa-chart-line" style="color: #3b82f6;"></i> Efficiency Recommendations</h4>
                <div class="insight-list">
        `;
        insights.efficiency_recommendations.forEach(rec => {
            html += `
                <div class="insight-item insight-info">
                    <div class="insight-content">
                        <p><strong>Driver ${rec.vehicle_id + 1}:</strong> ${rec.message}</p>
                        <small><i class="fas fa-arrow-right"></i> ${rec.recommendation}</small>
                    </div>
                </div>
            `;
        });
        html += '</div></div>';
    }
    
    // Risk Assessments
    if (insights.risk_assessments && insights.risk_assessments.length > 0) {
        html += `
            <div class="insight-section">
                <h4><i class="fas fa-exclamation-triangle" style="color: #ef4444;"></i> Risk Assessments</h4>
                <div class="insight-list">
        `;
        insights.risk_assessments.forEach(risk => {
            const riskColor = risk.risk_level === 'high' ? '#ef4444' : 
                             risk.risk_level === 'medium' ? '#f59e0b' : '#10b981';
            html += `
                <div class="insight-item insight-${risk.risk_level}">
                    <div class="insight-content">
                        <p><strong>Driver ${risk.vehicle_id + 1}:</strong> ${risk.message}</p>
                        <small><i class="fas fa-shield-alt"></i> ${risk.mitigation}</small>
                    </div>
                </div>
            `;
        });
        html += '</div></div>';
    }
    
    if (!html) {
        html = `
            <div style="text-align: center; color: #6b7280; padding: 20px;">
                <i class="fas fa-info-circle" style="font-size: 24px; margin-bottom: 8px;"></i>
                <p>All routes look good! No specific recommendations at this time.</p>
            </div>
        `;
    }
    
    container.innerHTML = html;
}

function formatTime(seconds) {
    if (!seconds || seconds === 0) return '0:00';
    
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    
    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}`;
    } else {
        return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
    }
}

function collectDriverProfiles() {
    // This function would collect driver profile data from the UI
    // For now, return default profiles
    const numRiders = parseInt(document.getElementById('num-riders').value) || 2;
    const profiles = [];
    
    for (let i = 0; i < numRiders; i++) {
        profiles.push({
            driver_id: `driver_${i + 1}`,
            name: `Driver ${i + 1}`,
            efficiency_score: 1.0,
            experience_months: 12,
            preferred_areas: [],
            max_orders_per_route: 10
        });
    }
    
    return profiles;
}
