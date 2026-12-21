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

// Auto-detect user's real location using GPS (High Accuracy -> Network Wi-Fi -> Client IP)
function requestBrowserPosition(onSuccess, onFailure) {
  if (!navigator.geolocation) {
    onFailure({ code: 0, message: 'Geolocation not supported' });
    return;
  }

  navigator.geolocation.getCurrentPosition(
    onSuccess,
    (err) => {
      // If user explicitly denied permission, do not retry; report directly
      if (err && err.code === 1) {
        onFailure(err);
        return;
      }
      // Retry with standard network/Wi-Fi accuracy (much faster & more reliable on laptops/indoors)
      navigator.geolocation.getCurrentPosition(
        onSuccess,
        onFailure,
        { timeout: 8000, enableHighAccuracy: false, maximumAge: 120000 }
      );
    },
    { timeout: 6000, enableHighAccuracy: true, maximumAge: 30000 }
  );
}

function detectAndCenterUserLocation() {
  requestBrowserPosition(
    (pos) => {
      userCoords.lat = pos.coords.latitude;
      userCoords.lng = pos.coords.longitude;
      displayUserLocationOnMap(userCoords.lat, userCoords.lng, "Your GPS Location");
    },
    () => {
      fetchUserLocationFromIP();
    }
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
      userCoords.lat = lat;
      userCoords.lng = lng;

      if (pickerMap && pickerMarker) {
        pickerMarker.setLatLng([lat, lng]);
        pickerMap.setView([lat, lng], 16);
      }
      if (mainMap) {
        mainMap.setView([lat, lng], 16, { animate: true });
      }
      setPickerCoordinates(lat, lng);
      autoFillAddressFromCoords(lat, lng, true);
      displayUserLocationOnMap(lat, lng, "Your GPS Location");
      resetBtnLabel();
    },
    async (err) => {
      if (err && err.code === 1 && typeof showNotificationToast === 'function') {
        showNotificationToast("Browser GPS permission is blocked. Click the lock/site-settings icon next to the URL to allow Location, or using your network city.");
      } else if (typeof showNotificationToast === 'function') {
        showNotificationToast("Precise GPS unavailable on this device; centering using your network location.");
      }
      await fetchUserLocationFromIP();
      if (pickerMap && pickerMarker) {
        pickerMarker.setLatLng([userCoords.lat, userCoords.lng]);
        pickerMap.setView([userCoords.lat, userCoords.lng], 15);
      }
      setPickerCoordinates(userCoords.lat, userCoords.lng);
      autoFillAddressFromCoords(userCoords.lat, userCoords.lng, true);
      resetBtnLabel();
    }
  );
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
