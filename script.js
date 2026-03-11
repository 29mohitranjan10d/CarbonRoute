const map = L.map('map', { zoomControl: false }).setView([13.0827, 80.2707], 12);
L.control.zoom({ position: 'topright' }).addTo(map);

L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap', subdomains: 'abcd', maxZoom: 19
}).addTo(map);

let routeLayers = [];
let startMarker = null;
let destMarker = null;
let startCoords = null;
let destCoords = null;
let pinMode = null;

let userTotalCo2Saved = 0;
let userTotalCo2Emitted = 0;
const WORST_CO2_PER_KM = 0.17;

const modesConfig = [
    { id: 'walk',   category: 'Zero Emission', name: "Walking",   profile: 'foot',    co2: 0,    cost: 0,  icon: "🚶", color: '#16a34a' },
    { id: 'cycle',  category: 'Zero Emission', name: "Cycling",   profile: 'bike',    co2: 0,    cost: 0,  icon: "🚲", color: '#16a34a' },
    { id: 'ev_car', category: 'Electric',      name: "EV Cab",    profile: 'driving', co2: 0.05, cost: 18, icon: "⚡", color: '#8b5cf6', apps: true },
    { id: 'moto',   category: 'Fuel',          name: "Moto Taxi", profile: 'driving', co2: 0.08, cost: 8,  icon: "🏍️", color: '#ef4444', apps: true },
    { id: 'auto',   category: 'Fuel',          name: "Auto",      profile: 'driving', co2: 0.12, cost: 15, icon: "🛺", color: '#f59e0b', apps: true },
    { id: 'mini',   category: 'Fuel',          name: "Mini Cab",  profile: 'driving', co2: 0.17, cost: 22, icon: "🚗", color: '#ef4444', apps: true }
];

/* ── CUSTOM PIN ICONS ── */
function createPinIcon(type) {
    const color = type === 'start' ? '#16a34a' : '#ef4444';
    const label = type === 'start' ? 'A' : 'B';
    return L.divIcon({
        className: '',
        html: `
            <div style="
                width:36px; height:36px; border-radius:50% 50% 50% 0;
                background:${color}; transform:rotate(-45deg);
                box-shadow:0 4px 14px rgba(0,0,0,0.25);
                border:3px solid white; display:flex; align-items:center; justify-content:center;
            ">
                <span style="transform:rotate(45deg); color:white; font-weight:800; font-size:13px; font-family:'Outfit',sans-serif;">${label}</span>
            </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -36]
    });
}

/* ── TOAST NOTIFICATION ── */
function showToast(msg, type = 'info') {
    const existing = document.getElementById('map-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = 'map-toast';
    const bg = type === 'success' ? '#16a34a' : type === 'error' ? '#ef4444' : '#1e293b';
    toast.style.cssText = `
        position:fixed; bottom:32px; left:50%; transform:translateX(-50%);
        background:${bg}; color:white; padding:12px 22px; border-radius:40px;
        font-family:'Outfit',sans-serif; font-size:0.85rem; font-weight:600;
        box-shadow:0 8px 24px rgba(0,0,0,0.2); z-index:9999;
        animation:toastIn 0.3s cubic-bezier(0.34,1.56,0.64,1) both;
        display:flex; align-items:center; gap:8px; white-space:nowrap;
    `;
    toast.innerHTML = msg;
    document.body.appendChild(toast);
    setTimeout(() => {
        toast.style.animation = 'toastOut 0.3s ease forwards';
        setTimeout(() => toast.remove(), 300);
    }, 2800);
}

const toastStyle = document.createElement('style');
toastStyle.textContent = `
    @keyframes toastIn { from { opacity:0; transform:translateX(-50%) translateY(16px); } to { opacity:1; transform:translateX(-50%) translateY(0); } }
    @keyframes toastOut { to { opacity:0; transform:translateX(-50%) translateY(12px); } }
`;
document.head.appendChild(toastStyle);

/* ── PIN MODE CONTROLS ── */
function activatePinMode(type) {
    pinMode = type;
    map.getContainer().style.cursor = 'crosshair';
    const label = type === 'start' ? '📍 Click map to set Start (A)' : '📍 Click map to set Destination (B)';
    showToast(label);
    document.getElementById('pin-start-btn').classList.toggle('pin-btn-active', type === 'start');
    document.getElementById('pin-dest-btn').classList.toggle('pin-btn-active', type === 'dest');
}

function deactivatePinMode() {
    pinMode = null;
    map.getContainer().style.cursor = '';
    document.getElementById('pin-start-btn').classList.remove('pin-btn-active');
    document.getElementById('pin-dest-btn').classList.remove('pin-btn-active');
}

/* ── MAP CLICK: DROP PIN ── */
map.on('click', async function(e) {
    if (!pinMode) return;
    const { lat, lng } = e.latlng;
    const type = pinMode;
    deactivatePinMode();

    let label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
        const data = await res.json();
        if (data.display_name) label = data.display_name.split(',').slice(0, 3).join(', ');
    } catch(e) {}

    if (type === 'start') {
        if (startMarker) map.removeLayer(startMarker);
        startMarker = L.marker([lat, lng], { icon: createPinIcon('start') }).addTo(map);
        startCoords = { lat, lon: lng };
        document.getElementById('start').value = label;
        fetchEnvironmentData(lat, lng);
        showToast('✅ Start point set!', 'success');
    } else {
        if (destMarker) map.removeLayer(destMarker);
        destMarker = L.marker([lat, lng], { icon: createPinIcon('dest') }).addTo(map);
        destCoords = { lat, lon: lng };
        document.getElementById('dest').value = label;
        showToast('✅ Destination set!', 'success');
    }
});

/* ── THEME TOGGLE ── */
function toggleTheme() {
    document.body.classList.toggle('dark-theme');
    const btn = document.querySelector('.theme-toggle');
    btn.innerText = document.body.classList.contains('dark-theme') ? '☀️' : '🌙';
}

/* ── WEATHER + AQI ── */
async function fetchEnvironmentData(lat, lon) {
    try {
        const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,is_day`);
        const weatherData = await weatherRes.json();
        const temp = Math.round(weatherData.current.temperature_2m);
        const isDay = weatherData.current.is_day;

        if (isDay === 0 && !document.body.classList.contains('dark-theme')) toggleTheme();
        else if (isDay === 1 && document.body.classList.contains('dark-theme')) toggleTheme();

        document.getElementById('weather-icon').innerText = isDay ? '☀️' : '🌙';
        document.getElementById('weather-text').innerText = `${temp}°C`;
        document.getElementById('weather-widget').style.display = 'inline-flex';

        const aqiRes = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi`);
        const aqiData = await aqiRes.json();
        const aqi = Math.round(aqiData.current.european_aqi);
        const aqiPill = document.getElementById('aqi-widget');
        const aqiText = document.getElementById('aqi-text');
        if (isNaN(aqi)) { aqiPill.style.display = 'none'; return; }
        aqiText.innerText = `AQI: ${aqi}`;
        if (aqi > 60) { aqiText.innerText += ' · Mask up!'; aqiPill.style.borderColor = '#ef4444'; }
        else { aqiPill.style.borderColor = '#16a34a'; }
        aqiPill.style.display = 'inline-flex';
    } catch (e) { console.log('Environment API fetch failed.'); }
}

/* ── CURRENT LOCATION ── */
function useCurrentLocation() {
    navigator.geolocation.getCurrentPosition(async (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        startCoords = { lat, lon };
        if (startMarker) map.removeLayer(startMarker);
        startMarker = L.marker([lat, lon], { icon: createPinIcon('start') }).addTo(map);
        fetchEnvironmentData(lat, lon);
        document.getElementById('start').value = '📍 Current Location';
        map.setView([lat, lon], 14);
        showToast('✅ Start set to current location', 'success');
    }, () => showToast('❌ Could not get location', 'error'));
}

/* ── AUTOCOMPLETE ── */
function setupAutocomplete(inputId, suggestionsId, isStart) {
    const input = document.getElementById(inputId);
    const list = document.getElementById(suggestionsId);

    // Portal the list to document.body so no parent overflow can ever clip it
    document.body.appendChild(list);

    function positionList() {
        const rect = input.getBoundingClientRect();
        list.style.position = 'fixed';
        list.style.top  = (rect.bottom + 4) + 'px';
        list.style.left = rect.left + 'px';
        list.style.width = rect.width + 'px';
        list.style.zIndex = '999999';
    }

    let timeout = null;

    input.addEventListener('input', function() {
        clearTimeout(timeout);
        if (this.value.length < 3) { list.style.display = 'none'; return; }
        timeout = setTimeout(async () => {
            try {
                const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(this.value)}&limit=5`);
                const data = await res.json();
                list.innerHTML = '';
                if (data.length > 0) {
                    positionList();
                    list.style.display = 'block';
                    data.forEach(item => {
                        const div = document.createElement('div');
                        div.className = 'suggestion-item';
                        div.innerText = item.display_name.split(',').slice(0, 3).join(', ');
                        div.onmousedown = (e) => {
                            e.preventDefault();
                            input.value = div.innerText;
                            list.style.display = 'none';
                            const coords = { lat: parseFloat(item.lat), lon: parseFloat(item.lon) };
                            if (isStart) {
                                startCoords = coords;
                                if (startMarker) map.removeLayer(startMarker);
                                startMarker = L.marker([coords.lat, coords.lon], { icon: createPinIcon('start') }).addTo(map);
                                fetchEnvironmentData(coords.lat, coords.lon);
                            } else {
                                destCoords = coords;
                                if (destMarker) map.removeLayer(destMarker);
                                destMarker = L.marker([coords.lat, coords.lon], { icon: createPinIcon('dest') }).addTo(map);
                            }
                        };
                        list.appendChild(div);
                    });
                } else {
                    list.style.display = 'none';
                }
            } catch(e) { list.style.display = 'none'; }
        }, 450);
    });

    input.addEventListener('blur', () => setTimeout(() => list.style.display = 'none', 150));
    window.addEventListener('resize', () => { if (list.style.display === 'block') positionList(); });
}

setupAutocomplete('start', 'start-suggestions', true);
setupAutocomplete('dest', 'dest-suggestions', false);

/* ── ANIMATE NUMBER ── */
function animateValue(id, start, end, duration) {
    let current = start;
    const stepTime = 50;
    const increment = end / (duration / stepTime);
    const obj = document.getElementById(id);
    const timer = setInterval(() => {
        current += increment;
        obj.innerHTML = current.toFixed(1);
        if (current >= end) { obj.innerHTML = end.toFixed(1); clearInterval(timer); }
    }, stepTime);
}

/* ── MAIN CALCULATION ── */
async function startCalculation() {
    if (!startCoords || !destCoords) {
        showToast('⚠️ Please set both Start and Destination', 'error');
        return;
    }

    document.getElementById('results').style.display = 'block';
    document.getElementById('btn-text').style.display = 'none';
    document.getElementById('btn-loader').style.display = 'inline';

    routeLayers.forEach(l => map.removeLayer(l));
    routeLayers = [];

    try {
        const [bikeData, driveData] = await Promise.all([
            fetchRoute('bike', false),
            fetchRoute('driving', true)
        ]);
        const sorted = driveData.routes.sort((a, b) => a.distance - b.distance);
        const distKm = sorted[0].distance / 1000;
        const worstCo2 = distKm * WORST_CO2_PER_KM;

        document.getElementById('impact-widget').style.display = 'flex';
        animateValue('co2-saved', 0, worstCo2, 1000);

        const routesToDraw = [];
        if (bikeData.routes[0] && bikeData.routes[0].distance < 30000) {
            routesToDraw.push({ data: bikeData.routes[0], color: '#22c55e', style: 'snake' });
        }
        routesToDraw.push({ data: sorted[0], color: '#f59e0b', style: 'solid' });
        if (sorted.length > 1) {
            routesToDraw.push({ data: sorted[sorted.length - 1], color: '#ef4444', style: 'dashed' });
        }

        drawMultiRoutes(routesToDraw);
        renderGroupedCards(sorted[0], bikeData.routes[0]);

    } catch (err) {
        showToast('❌ Route unavailable. Try closer locations.', 'error');
    } finally {
        document.getElementById('btn-text').style.display = 'inline';
        document.getElementById('btn-loader').style.display = 'none';
    }
}

async function fetchRoute(profile, alt) {
    const res = await fetch(`https://router.project-osrm.org/route/v1/${profile}/${startCoords.lon},${startCoords.lat};${destCoords.lon},${destCoords.lat}?overview=full&geometries=geojson&alternatives=${alt}`);
    return await res.json();
}

function drawMultiRoutes(routes) {
    const bounds = L.latLngBounds();
    routes.forEach(route => {
        const line = L.geoJSON(route.data.geometry, {
            className: route.style === 'snake' ? 'animated-route' : '',
            style: { color: route.color, weight: 5, opacity: 0.85, dashArray: route.style === 'dashed' ? '10,10' : '' }
        }).addTo(map);
        routeLayers.push(line);
        bounds.extend(line.getBounds());
    });
    map.fitBounds(bounds, { padding: [50, 460] });
}

/* ── RENDER CARDS ── */
function renderGroupedCards(driveData, bikeData) {
    const wrapper = document.getElementById('cards-wrapper');
    wrapper.innerHTML = '';

    const uberLink = `https://m.uber.com/ul/?action=setPickup&pickup[latitude]=${startCoords.lat}&pickup[longitude]=${startCoords.lon}&dropoff[latitude]=${destCoords.lat}&dropoff[longitude]=${destCoords.lon}`;
    const olaLink = `https://book.olacabs.com/`;
    const rapidoLink = `https://www.rapido.bike/`;

    modesConfig.forEach(mode => {
        const data = (mode.profile === 'bike' || mode.profile === 'foot') ? bikeData : driveData;
        if (!data) return;
        const distKm = parseFloat((data.distance / 1000).toFixed(1));
        if (mode.id === 'walk' && distKm > 8) return;

        const baseDriveMin = driveData.duration / 60;
        let timeMin;
        if (mode.id === 'walk')       timeMin = Math.round((distKm / 5) * 60);
        else if (mode.id === 'cycle') timeMin = Math.round((distKm / 15) * 60);
        else if (mode.id === 'moto')  timeMin = Math.round(baseDriveMin * 0.75);
        else if (mode.id === 'auto')  timeMin = Math.round(baseDriveMin * 1.15);
        else                          timeMin = Math.round(baseDriveMin);

        const totalCo2 = (mode.co2 * distKm).toFixed(2);
        const cost = Math.round(mode.cost * distKm);

        let statsHtml = `<div>⏱ <span class="stat-val">${timeMin} min</span></div>`;
        if (mode.id === 'walk') {
            statsHtml += `<div>🔥 <span class="stat-val">${Math.round(distKm * 55)} kcal</span></div>`;
        } else if (mode.id === 'cycle') {
            statsHtml += `<div>🔥 <span class="stat-val">${Math.round(distKm * 25)} kcal</span></div>`;
        } else {
            statsHtml += `<div>💨 <span class="stat-val">${totalCo2} kg CO₂</span></div>`;
        }

        let appsHtml = '';
        if (mode.apps) {
            appsHtml = `
                <div class="app-actions">
                    <a href="${uberLink}" target="_blank" class="app-btn uber" onclick="bookRide(${mode.co2},${distKm})">🚘 Uber</a>
                    <a href="${olaLink}" target="_blank" class="app-btn ola" onclick="bookRide(${mode.co2},${distKm})">🟢 Ola</a>
                    <a href="${rapidoLink}" target="_blank" class="app-btn rapido" onclick="bookRide(${mode.co2},${distKm})">🛵 Rapido</a>
                </div>`;
        }

        const isGreenest = mode.co2 === 0;
        const card = document.createElement('div');
        card.className = `route-card${isGreenest ? ' is-greenest' : ''}`;
        card.style.setProperty('--card-color', mode.color);
        card.innerHTML = `
            ${isGreenest ? '<span class="green-badge">🌱 Greenest</span>' : ''}
            <div class="card-row">
                <div class="mode-icon">${mode.icon}</div>
                <div class="card-info">
                    <div class="mode-title">${mode.name}</div>
                    <div class="stats-flex">${statsHtml}</div>
                    <div class="cost-highlight">₹${cost}</div>
                    ${appsHtml}
                </div>
            </div>
            ${isGreenest ? `<button class="go-green-btn" onclick="bookRide(${mode.co2},${distKm})">Go Green! 🌿</button>` : ''}
        `;
        wrapper.appendChild(card);
    });
}

/* ── BOOK RIDE / CO2 TRACKER ── */
function bookRide(vehicleCo2PerKm, distanceKm) {
    const emittedThisRide = vehicleCo2PerKm * distanceKm;
    const worstPossibleEmissions = WORST_CO2_PER_KM * distanceKm;
    const savedThisRide = worstPossibleEmissions - emittedThisRide;

    userTotalCo2Emitted += emittedThisRide;
    userTotalCo2Saved += savedThisRide;

    document.getElementById('lifetime-emitted').innerText = `💨 Emitted: ${userTotalCo2Emitted.toFixed(1)} kg`;
    document.getElementById('lifetime-saved').innerText = `🌍 Saved: ${userTotalCo2Saved.toFixed(1)} kg`;

    const emitBadge = document.getElementById('lifetime-emitted');
    const saveBadge = document.getElementById('lifetime-saved');

    if (emittedThisRide > 0) {
        emitBadge.style.transform = 'scale(1.08)';
        setTimeout(() => { emitBadge.style.transform = 'scale(1)'; }, 300);
    }
    if (vehicleCo2PerKm === 0) {
        confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 }, colors: ['#22c55e', '#16a34a', '#fcd34d'] });
    } else if (savedThisRide > 0) {
        saveBadge.style.transform = 'scale(1.08)';
        setTimeout(() => { saveBadge.style.transform = 'scale(1)'; }, 300);
    }
    if (userTotalCo2Saved >= 5.0) {
        setTimeout(() => { document.getElementById('achievement-modal').style.display = 'flex'; }, 1000);
        userTotalCo2Saved = 0;
    }
}

function closeModal() {
    document.getElementById('achievement-modal').style.display = 'none';
}