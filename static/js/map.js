// FixMyStreet - Complete India High-Detail Street Map & Geocoding

let mainMap = null;
let mainMarkersLayer = null;
let pickerMap = null;
let pickerMarker = null;
let userLocationMarker = null;
let userCoords = { lat: 27.4980, lng: 77.6820, city: "Mathura", region: "Uttar Pradesh" }; // Default to detected Indian region
window.userCoords = userCoords;

// Layer storage for Satellite / Street switch
let streetLayer = null;
let satelliteLayer = null;
let currentLayerName = 'street';

function initMainMap(reports = []) {
  const mapElement = document.getElementById('leaflet-map');
  if (!mapElement) return;

  if (!mainMap) {
    // OpenStreetMap Standard Tiles - Deepest Street-level mapping in India down to galli/chowk
    streetLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    });

    // Satellite Imagery Layer (Esri World Imagery)
    satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
    });

    mainMap = L.map('leaflet-map', {
      center: [userCoords.lat, userCoords.lng],
      zoom: 14,
      zoomControl: true,
      scrollWheelZoom: true,
      layers: [streetLayer]
    });

    mainMarkersLayer = L.layerGroup().addTo(mainMap);

    // Auto-detect user's real Indian location on load
    detectAndCenterUserLocation();
  }

  updateMapMarkers(reports);
}

// Toggle between Street map and Satellite imagery
function toggleMapLayer() {
  if (!mainMap) return;
  const btn = document.getElementById('btn-map-layer-toggle');

  if (currentLayerName === 'street') {
    mainMap.removeLayer(streetLayer);
    mainMap.addLayer(satelliteLayer);
    currentLayerName = 'satellite';
    if (btn) btn.innerHTML = `<i class="fa-solid fa-map mr-1"></i> ${window.currentLang === 'hi' ? 'सड़क मैप' : 'Street Map'}`;
  } else {
    mainMap.removeLayer(satelliteLayer);
    mainMap.addLayer(streetLayer);
    currentLayerName = 'street';
    if (btn) btn.innerHTML = `<i class="fa-solid fa-satellite mr-1"></i> ${window.currentLang === 'hi' ? 'सैटेलाइट' : 'Satellite'}`;
  }
}

// Auto-detect user's real location using GPS (High Accuracy -> Network Wi-Fi -> Saved Spot / Client IP)
function requestBrowserPosition(onSuccess, onFailure, forceFresh = false) {
  if (!navigator.geolocation) {
    onFailure({ code: 0, message: 'Geolocation not supported' });
    return;
  }

  navigator.geolocation.getCurrentPosition(
    onSuccess,
    (err) => {
      if (err && err.code === 1) {
        onFailure(err);
        return;
      }
      // Retry with standard Wi-Fi/network positioning (fast & reliable on Windows/macOS laptops)
      navigator.geolocation.getCurrentPosition(
        onSuccess,
        onFailure,
        { timeout: 8000, enableHighAccuracy: false, maximumAge: forceFresh ? 0 : 60000 }
      );
    },
    { timeout: 9000, enableHighAccuracy: true, maximumAge: forceFresh ? 0 : 15000 }
  );
}

function updateAccuracyBadge(type, detailText) {
  const badge = document.getElementById('location-accuracy-badge');
  if (!badge) return;
  badge.classList.remove('hidden', 'bg-emerald-50', 'border-emerald-200', 'text-emerald-800', 'bg-amber-50', 'border-amber-300', 'text-amber-900', 'bg-sky-50', 'border-sky-200', 'text-sky-900');

  if (type === 'exact') {
    badge.classList.add('bg-emerald-50', 'border-emerald-200', 'text-emerald-800');
  } else if (type === 'saved') {
    badge.classList.add('bg-sky-50', 'border-sky-200', 'text-sky-900');
  } else {
    badge.classList.add('bg-amber-50', 'border-amber-300', 'text-amber-900');
  }
  badge.textContent = detailText;
}

function detectAndCenterUserLocation() {
  const saved = JSON.parse(localStorage.getItem('fms_saved_user_location') || 'null');

  requestBrowserPosition(
    (pos) => {
      const acc = pos.coords.accuracy || 0;
      // If device GPS/Wi-Fi is reasonably accurate (< 2km), use it; otherwise prefer user's saved spot if set
      if (acc > 2000 && saved && saved.lat && saved.lng) {
        userCoords.lat = saved.lat;
        userCoords.lng = saved.lng;
        displayUserLocationOnMap(saved.lat, saved.lng, saved.label || "Your Saved Spot");
        return;
      }
      userCoords.lat = pos.coords.latitude;
      userCoords.lng = pos.coords.longitude;
      displayUserLocationOnMap(userCoords.lat, userCoords.lng, `Your Device Location (±${Math.round(acc)}m)`);
    },
    () => {
      if (saved && saved.lat && saved.lng) {
        userCoords.lat = saved.lat;
        userCoords.lng = saved.lng;
        displayUserLocationOnMap(saved.lat, saved.lng, saved.label || "Your Saved Spot");
      } else {
        fetchUserLocationFromIP();
      }
    },
    false
  );
}

async function fetchUserLocationFromIP() {
  try {
    const res = await fetch('/api/my-location');
    const data = await res.json();
    if (data.success) {
      userCoords.lat = data.lat;
      userCoords.lng = data.lng;
      userCoords.city = data.city;
      userCoords.region = data.region;
      displayUserLocationOnMap(data.lat, data.lng, data.display);
    }
  } catch (err) {
    console.warn("Could not get IP location:", err);
  }
}

function displayUserLocationOnMap(lat, lng, label) {
  if (!mainMap) return;

  if (userLocationMarker) {
    mainMap.removeLayer(userLocationMarker);
  }

  // Pulsating blue location dot for user
  const userIcon = L.divIcon({
    html: `
      <div class="relative flex items-center justify-center w-8 h-8">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
        <span class="relative inline-flex rounded-full h-4 w-4 bg-blue-600 border-2 border-white shadow-md"></span>
      </div>
    `,
    className: 'user-gps-dot',
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });

  userLocationMarker = L.marker([lat, lng], { icon: userIcon }).addTo(mainMap);
  userLocationMarker.bindPopup(`
    <div class="p-1 text-xs font-sans text-center">
      <div class="font-bold text-blue-700"><i class="fa-solid fa-location-crosshairs mr-1"></i>${window.currentLang === 'hi' ? 'आपकी वर्तमान लोकेशन' : 'You are here'}</div>
      <div class="text-[11px] text-slate-600 mt-0.5">${label}</div>
    </div>
  `);

  mainMap.setView([lat, lng], 14, { animate: true });
}

function updateMapMarkers(reports = []) {
  if (!mainMap || !mainMarkersLayer) return;

  mainMarkersLayer.clearLayers();

  reports.forEach(report => {
    if (!report.lat || !report.lng) return;

    let pinClass = 'pin-orange';
    let iconClass = 'fa-exclamation';

    if (report.status === 'resolved') {
      pinClass = 'pin-green';
      iconClass = 'fa-check';
    } else if (report.status === 'in_progress' || report.category === 'water') {
      pinClass = 'pin-blue';
      iconClass = 'fa-wrench';
    } else if (report.status === 'inspected') {
      pinClass = 'pin-blue';
      iconClass = 'fa-person-walking';
    } else {
      pinClass = 'pin-orange';
      iconClass = 'fa-exclamation';
    }

    const markerHtml = `
      <div class="map-pin-badge ${pinClass}">
        <i class="fa-solid ${iconClass}"></i>
      </div>
    `;

    const customIcon = L.divIcon({
      html: markerHtml,
      className: 'custom-fms-marker',
      iconSize: [32, 32],
      iconAnchor: [16, 32],
      popupAnchor: [0, -28]
    });

    const marker = L.marker([report.lat, report.lng], { icon: customIcon });

    marker.on('click', () => {
      if (typeof window.selectReport === 'function') {
        window.selectReport(report.id);
      }
    });

    const defaultStatusMap = {
      reported: 'Reported',
      inspected: 'Inspection confirmed',
      team_assigned: 'Team assigned',
      in_progress: 'Work in progress',
      resolved: 'Fixed'
    };
    const isHi = window.currentLang === 'hi';
    const statusLabel = (isHi && window.statusMapHi)
      ? (window.statusMapHi[report.status] || report.status)
      : ((window.statusMapEn && window.statusMapEn[report.status]) || defaultStatusMap[report.status] || report.status);

    const popupHtml = `
      <div class="p-1 font-sans text-xs">
        <span class="inline-block px-2 py-0.5 rounded font-bold text-[10px] mb-1 badge-status-${report.status}">${statusLabel}</span>
        <div class="font-bold text-slate-900 mb-0.5">${escapeHtml(report.title)}</div>
        <div class="text-slate-500 mb-2">${escapeHtml(report.ward || report.street_address)}</div>
        <button onclick="window.selectReport(${report.id})" class="w-full py-1 px-2 bg-[#164e3f] hover:bg-[#103b30] text-white font-bold rounded text-[11px]">
          ${isHi ? 'विवरण देखें' : 'View Details'}
        </button>
      </div>
    `;

    marker.bindPopup(popupHtml);
    mainMarkersLayer.addLayer(marker);
  });
}

function focusMapOnReport(lat, lng) {
  if (mainMap && lat && lng) {
    mainMap.setView([lat, lng], 16, { animate: true });
  }
}

// Search ANY Indian location (Street, Area, District, State, Pincode)
let searchMarker = null;

async function searchIndianLocation(query) {
  if (!query || !query.trim()) return;
  query = query.trim();

  const searchBox = document.getElementById('map-search-input');
  const originalVal = searchBox.value;
  searchBox.value = `${query} (Searching...)`;

  try {
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
    const results = await res.json();

    if (results && results.length > 0) {
      const top = results[0];
      userCoords.lat = top.lat;
      userCoords.lng = top.lng;
      if (mainMap) {
        mainMap.flyTo([top.lat, top.lng], 16, { duration: 1.5 });

        if (searchMarker) mainMap.removeLayer(searchMarker);

        const pinHtml = `
          <div class="map-pin-badge bg-rose-600 border-2 border-white shadow-lg text-white">
            <i class="fa-solid fa-location-dot"></i>
          </div>
        `;
        searchMarker = L.marker([top.lat, top.lng], {
          icon: L.divIcon({ html: pinHtml, className: 'search-pin', iconSize: [32, 32], iconAnchor: [16, 32] })
        }).addTo(mainMap);

        searchMarker.bindPopup(`
          <div class="p-1 text-xs font-sans">
            <div class="font-bold text-rose-600 mb-0.5"><i class="fa-solid fa-map-pin mr-1"></i>${window.currentLang === 'hi' ? 'खोजा गया स्थान' : 'Found Location'}</div>
            <div class="text-slate-700 leading-snug">${escapeHtml(top.display_name)}</div>
            <button onclick="openNewReportAtCoords(${top.lat}, ${top.lng}, '${escapeHtml(top.display_name).replace(/'/g, "\\'")}')" class="mt-2 w-full py-1 px-2 bg-[#164e3f] text-white text-[11px] font-bold rounded">
              + ${window.currentLang === 'hi' ? 'यहाँ समस्या दर्ज करें' : 'Report Issue Here'}
            </button>
          </div>
        `).openPopup();
      }
    } else {
      alert(window.currentLang === 'hi' ? 'यह स्थान नहीं मिला। कृपया शहर, पिनकोड या गली का नाम जांचें।' : 'Location not found. Please check city name, street or pincode.');
    }
  } catch (err) {
    console.error("Geocode search failed:", err);
  } finally {
    searchBox.value = originalVal;
  }
}

// Picker Map initialization for Report Modal with Reverse Geocoding
function initPickerMap(initialLat, initialLng) {
  const container = document.getElementById('picker-map');
  if (!container) return;

  const lat = initialLat || userCoords.lat || 27.4980;
  const lng = initialLng || userCoords.lng || 77.6820;

  setTimeout(() => {
    if (!pickerMap) {
      pickerMap = L.map('picker-map', {
        center: [lat, lng],
        zoom: 15,
        zoomControl: true
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(pickerMap);

      const markerHtml = `
        <div class="map-pin-badge bg-[#164e3f] border-2 border-white shadow-lg text-white">
          <i class="fa-solid fa-location-dot"></i>
        </div>
      `;

      pickerMarker = L.marker([lat, lng], {
        draggable: true,
        icon: L.divIcon({
          html: markerHtml,
          className: 'custom-fms-marker',
          iconSize: [32, 32],
          iconAnchor: [16, 32]
        })
      }).addTo(pickerMap);

      pickerMarker.on('dragend', function (e) {
        const pos = e.target.getLatLng();
        setPickerCoordinates(pos.lat, pos.lng);
        autoFillAddressFromCoords(pos.lat, pos.lng, true);
      });

      pickerMap.on('click', function (e) {
        pickerMarker.setLatLng(e.latlng);
        setPickerCoordinates(e.latlng.lat, e.latlng.lng);
        autoFillAddressFromCoords(e.latlng.lat, e.latlng.lng, true);
      });
    } else {
      pickerMap.invalidateSize();
      pickerMarker.setLatLng([lat, lng]);
      pickerMap.setView([lat, lng], 15);
    }

    setPickerCoordinates(lat, lng);
    autoFillAddressFromCoords(lat, lng, false);
  }, 250);
}

function setPickerCoordinates(lat, lng) {
  const latInput = document.getElementById('input-lat');
  const lngInput = document.getElementById('input-lng');
  const displayCoord = document.getElementById('display-coordinates');

  if (latInput) latInput.value = lat.toFixed(5);
  if (lngInput) lngInput.value = lng.toFixed(5);
  if (displayCoord) {
    displayCoord.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }

  if (typeof window.checkNearbyDuplicates === 'function') {
    window.checkNearbyDuplicates(lat, lng);
  }
}

// Automatically populate address fields from coordinates in India
async function autoFillAddressFromCoords(lat, lng, forceOverwrite = false) {
  const streetInput = document.getElementById('report-street-input');
  const wardInput = document.getElementById('report-ward-input');
  const addressBadge = document.getElementById('detected-address-badge');

  if (addressBadge) addressBadge.textContent = window.currentLang === 'hi' ? "पता खोजा जा रहा है..." : "Resolving street address...";

  try {
    const res = await fetch(`/api/reverse-geocode?lat=${lat}&lng=${lng}`);
    const data = await res.json();

    if (data.success) {
      if (streetInput && (forceOverwrite || !streetInput.value)) {
        streetInput.value = data.street || data.city || '';
      }
      if (wardInput && (forceOverwrite || !wardInput.value)) {
        wardInput.value = data.ward || `${data.city}, ${data.state}`;
      }
      if (addressBadge) {
        addressBadge.textContent = data.display_name ? `📍 ${data.display_name.substring(0, 60)}...` : '';
      }
    }
  } catch (err) {
    console.warn("Reverse geocode error:", err);
    if (addressBadge) addressBadge.textContent = "";
  }
}

function locateUser() {
  const btn = document.getElementById('btn-locate-me');
  if (btn) btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Locating...`;

  const resetBtnLabel = () => {
    if (btn) {
      btn.innerHTML = `<i class="fa-solid fa-crosshairs mr-1"></i> ${window.currentLang === 'hi' ? 'मेरी वर्तमान लोकेशन लें' : 'Use Current GPS'}`;
    }
  };

  requestBrowserPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const acc = Math.round(pos.coords.accuracy || 0);
      userCoords.lat = lat;
      userCoords.lng = lng;

      if (pickerMap && pickerMarker) {
        pickerMarker.setLatLng([lat, lng]);
        pickerMap.setView([lat, lng], acc > 2000 ? 13 : 16);
      }
      if (mainMap) {
        mainMap.setView([lat, lng], acc > 2000 ? 13 : 16, { animate: true });
      }
      setPickerCoordinates(lat, lng);
      autoFillAddressFromCoords(lat, lng, true);
      displayUserLocationOnMap(lat, lng, `Your Device Location (±${acc}m)`);

      if (acc > 2000) {
        updateAccuracyBadge('approx', `⚠️ Approximate ISP/Wi-Fi location (±${(acc / 1000).toFixed(1)} km). If inaccurate on your laptop, search your exact street above or drag the pin.`);
      } else {
        updateAccuracyBadge('exact', `✅ Exact Device Location detected (±${acc}m)`);
      }
      resetBtnLabel();
    },
    async (err) => {
      if (err && err.code === 1) {
        updateAccuracyBadge('approx', `⚠️ Browser Location permission is blocked. Allow Location in the address bar (🔒 icon) or search your exact street above.`);
        if (typeof showNotificationToast === 'function') {
          showNotificationToast("Browser GPS permission is blocked. Allow Location in your browser or use 'Find Spot' above the map.");
        }
      } else {
        updateAccuracyBadge('approx', `⚠️ Device GPS unavailable (turn on Windows Location Services or search your exact street above).`);
      }
      await fetchUserLocationFromIP();
      if (pickerMap && pickerMarker) {
        pickerMarker.setLatLng([userCoords.lat, userCoords.lng]);
        pickerMap.setView([userCoords.lat, userCoords.lng], 13);
      }
      setPickerCoordinates(userCoords.lat, userCoords.lng);
      autoFillAddressFromCoords(userCoords.lat, userCoords.lng, true);
      resetBtnLabel();
    },
    true
  );
}

async function searchPickerLocation() {
  const input = document.getElementById('picker-search-input');
  const q = (input?.value || '').trim();
  if (!q) return;

  updateAccuracyBadge('saved', `🔍 Searching for "${q}"...`);
  try {
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
    const results = await res.json();
    if (results && results.length > 0) {
      const top = results[0];
      userCoords.lat = top.lat;
      userCoords.lng = top.lng;
      if (pickerMap && pickerMarker) {
        pickerMarker.setLatLng([top.lat, top.lng]);
        pickerMap.setView([top.lat, top.lng], 16);
      }
      if (mainMap) {
        mainMap.setView([top.lat, top.lng], 15, { animate: true });
      }
      setPickerCoordinates(top.lat, top.lng);
      autoFillAddressFromCoords(top.lat, top.lng, true);
      displayUserLocationOnMap(top.lat, top.lng, top.display_name || q);
      updateAccuracyBadge('exact', `📍 Pinned to: ${(top.display_name || q).substring(0, 55)}...`);
    } else {
      updateAccuracyBadge('approx', `No exact match found for "${q}". Try adding your city or pincode.`);
    }
  } catch (e) {
    updateAccuracyBadge('approx', `Could not search right now. Drag the map marker manually.`);
  }
}

function saveCurrentPinAsHome() {
  const lat = parseFloat(document.getElementById('input-lat')?.value || userCoords.lat);
  const lng = parseFloat(document.getElementById('input-lng')?.value || userCoords.lng);
  const street = document.getElementById('report-street-input')?.value || '';
  const ward = document.getElementById('report-ward-input')?.value || '';
  const label = [street, ward].filter(Boolean).join(', ') || 'Your Saved Spot';

  localStorage.setItem('fms_saved_user_location', JSON.stringify({ lat, lng, label }));
  userCoords.lat = lat;
  userCoords.lng = lng;
  updateAccuracyBadge('saved', `🔖 Saved "${label}" as your default location on this device!`);
  if (typeof showNotificationToast === 'function') {
    showNotificationToast(`Saved your location (${label}). Future reports on this laptop will start here!`);
  }
}

function openNewReportAtCoords(lat, lng, address) {
  openNewReportModal();
  setTimeout(() => {
    if (pickerMap && pickerMarker) {
      pickerMarker.setLatLng([lat, lng]);
      pickerMap.setView([lat, lng], 16);
    }
    setPickerCoordinates(lat, lng);
    const streetInput = document.getElementById('report-street-input');
    const wardInput = document.getElementById('report-ward-input');
    if (streetInput) streetInput.value = address.split(',')[0] || '';
    if (wardInput) wardInput.value = address;
  }, 300);
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
