// app.js – Bincom Citizen Reporting App (Cordova + WordPress REST API + JWT)

// === CONFIGURATION ===
const WP_BASE = "https://bincomcitizen.free.nf";
let currentUser = null;
let lastLat = null;
let lastLng = null;
let lastPictureData = null;

// === GEOLOCATION ===
function getLocation() {
  if (!navigator.geolocation) {
    alert("Geolocation not available");
    return;
  }
  navigator.geolocation.getCurrentPosition(
    function (pos) {
      lastLat = pos.coords.latitude;
      lastLng = pos.coords.longitude;
      document.getElementById("loc").textContent = `Location: ${lastLat}, ${lastLng}`;
    },
    function (err) {
      alert("Geo error: " + err.message);
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// === CAMERA ===
function takePicture() {
  if (!navigator.camera) {
    // In browser, we can't use the camera plugin, so show a message
    alert("Camera functionality is only available in the mobile app. For testing purposes, you can proceed without taking a picture.");
    return;
  }
  navigator.camera.getPicture(
    function (imageData) {
      lastPictureData = imageData;
      const preview = document.getElementById("preview");
      preview.src = "data:image/jpeg;base64," + imageData;
      preview.style.display = "block";
    },
    function (err) {
      alert("Camera error: " + err);
    },
    {
      quality: 70,
      destinationType: navigator.camera.DestinationType.DATA_URL,
      correctOrientation: true,
      saveToPhotoAlbum: false,
    }
  );
}

// === LOGIN (JWT AUTH) ===
async function loginUser(username, password) {
  try {
    const res = await fetch(`${WP_BASE}/wp-json/jwt-auth/v1/token`, {
      method: "POST",
      headers: { 
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({ username, password }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.message || `HTTP error! status: ${res.status}`);
    }

    const data = await res.json();

    if (data.token) {
      localStorage.setItem("jwt_token", data.token);
      currentUser = {
        username: data.user_display_name || username,
        id: data.user_id || 1,
        email: data.user_email
      };
      document.getElementById("loginBtn").style.display = "none";
      document.getElementById("logoutBtn").style.display = "inline-block";
      document.getElementById("loggedInAs").textContent = `Logged in as ${data.user_display_name}`;
      alert(`Welcome ${data.user_display_name || username}!`);
      
      // Fetch incidents after successful login
      fetchIncidents();
    } else {
      alert("Login failed: " + (data.message || "Invalid response from server"));
    }
  } catch (err) {
    console.error("Login error:", err);
    alert("Error logging in: " + err.message);
  }
}

// === SUBMIT NEW INCIDENT ===
async function submitIncident(title, description, categoryName) {
  const token = localStorage.getItem("jwt_token");
  if (!token) {
    alert("Please log in first");
    return;
  }

  if (!lastLat || !lastLng) {
    alert("Please get location before submitting");
    return;
  }

  // Map your category names to WordPress category IDs
  const categories = {
    accident: 2,
    fighting: 3,
    rioting: 4,
  };

  const categoryId = categories[categoryName.toLowerCase()] || 1;

  let postContent = `<p>${description}</p><p><strong>Location:</strong> Latitude: ${lastLat}, Longitude: ${lastLng}</p>`;
  
  // If there's picture data, add it to the post
  if (lastPictureData) {
    postContent += `<p><img src="data:image/jpeg;base64,${lastPictureData}" alt="Incident photo" style="max-width: 100%; height: auto;" /></p>`;
  }

  try {
    const res = await fetch(`${WP_BASE}/wp-json/wp/v2/posts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": "Bearer " + token,
      },
      body: JSON.stringify({
        title: title,
        content: postContent,
        status: "publish",
        categories: [categoryId],
      }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.message || `HTTP error! status: ${res.status}`);
    }

    const data = await res.json();
    if (data.id) {
      alert("Incident submitted successfully!");
      // Clear form after successful submission
      document.getElementById("title").value = "";
      document.getElementById("description").value = "";
      document.getElementById("categorySelect").value = "accident";
      lastPictureData = null;
      document.getElementById("preview").style.display = "none";
      document.getElementById("loc").textContent = "Location: unknown";
      fetchIncidents();
    } else {
      alert("Failed to post: " + (data.message || "unknown error"));
    }
  } catch (err) {
    console.error("Submission error:", err);
    alert("Error submitting incident: " + err.message);
  }
}

// === FETCH ALL INCIDENTS ===
async function fetchIncidents() {
  try {
    const res = await fetch(`${WP_BASE}/wp-json/wp/v2/posts?per_page=50&_embed`, {
      headers: {
        "Accept": "application/json"
      },
      mode: 'cors' // Explicitly set CORS mode
    });
    
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    
    const posts = await res.json();
    renderPosts(posts);
  } catch (e) {
    console.error("Fetch incidents error:", e);
    // Don't show alert for fetch errors during initialization to avoid spam
    if (!e.message.includes("Failed to fetch")) {
      alert("Failed to fetch incidents: " + e.message);
    }
  }
}

// === FETCH USER’S INCIDENTS ===
async function fetchMyIncidents() {
  if (!currentUser) {
    alert("Login to view your incidents");
    return;
  }
  try {
    const res = await fetch(
      `${WP_BASE}/wp-json/wp/v2/posts?author=${currentUser.id}&per_page=50&_embed`,
      {
        headers: {
          "Accept": "application/json"
        }
      }
    );
    
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    
    const posts = await res.json();
    renderPosts(posts);
  } catch (e) {
    console.error("Fetch my incidents error:", e);
    alert("Failed to fetch your incidents: " + e.message);
  }
}

// === RENDER POSTS ===
function renderPosts(posts) {
  const container = document.getElementById("incidentsList");
  container.innerHTML = "";
  if (!Array.isArray(posts)) {
    container.textContent = "No incidents found";
    return;
  }

  posts.forEach((p) => {
    const d = document.createElement("div");
    d.className = "incident";

    const h = document.createElement("h3");
    h.innerHTML = p.title.rendered;
    d.appendChild(h);

    const c = document.createElement("div");
    c.innerHTML = p.content.rendered;
    d.appendChild(c);

    if (p._embedded && p._embedded["wp:featuredmedia"]) {
      const img = document.createElement("img");
      img.src = p._embedded["wp:featuredmedia"][0].source_url;
      d.appendChild(img);
    }

    // Extract location from meta or content
    let metaText = "";
    if (p.meta && (p.meta.latitude || p.meta.longitude))
      metaText = `Location: ${p.meta.latitude || ""}, ${p.meta.longitude || ""}`;
    else {
      try {
        const m = p.content.rendered.match(
          /\{\s*"latitude"\s*:\s*([0-9.\-]+),\s*"longitude"\s*:\s*([0-9.\-]+)\s*\}/
        );
        if (m) metaText = `Location: ${m[1]}, ${m[2]}`;
      } catch (e) {}
    }

    if (metaText) {
      const small = document.createElement("small");
      small.textContent = metaText;
      d.appendChild(small);
    }

    container.appendChild(d);
  });
}

// === ONESIGNAL NOTIFICATIONS ===
function initializeOneSignal() {
  if (window.plugins && window.plugins.OneSignal) {
    // Replace with your actual OneSignal App ID
    window.plugins.OneSignal.setAppId("YOUR_ONESIGNAL_APP_ID_HERE");
    window.plugins.OneSignal.setNotificationOpenedHandler(function(jsonData) {
      console.log('notification opened: ' + JSON.stringify(jsonData));
      // Refresh incidents when notification is opened
      fetchIncidents();
    });
    
    // Prompt user for notification permissions
    window.plugins.OneSignal.promptForPushNotificationsWithUserResponse(function(accepted) {
      console.log('User accepted notifications: ' + accepted);
    });
  } else {
    console.log('OneSignal plugin not available');
  }
}

// === INITIALIZATION ===
function initializeApp() {
  console.log("App initialized");
  getLocation();
  fetchIncidents();
  
  // Initialize OneSignal for notifications (only works on mobile)
  initializeOneSignal();

  // Fill category dropdown
  const select = document.getElementById("categorySelect");
  ["Accident", "Fighting", "Rioting"].forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat.toLowerCase();
    opt.textContent = cat;
    select.appendChild(opt);
  });

  // Button listeners
  document.getElementById("getLocBtn").onclick = getLocation;
  // For camera functionality, only enable if Cordova is available
  if (navigator.camera) {
    document.getElementById("takePicBtn").onclick = takePicture;
  } else {
    // In browser, disable camera functionality or show message
    document.getElementById("takePicBtn").onclick = () => {
      alert("Camera functionality only available in mobile app. For testing, you can skip this step.");
    };
  }

  document.getElementById("loginBtn").onclick = async () => {
    const user = document.getElementById("username").value.trim();
    const pass = document.getElementById("appPassword").value.trim();
    if (!user || !pass) return alert("Enter username and password");
    await loginUser(user, pass);
  };

  document.getElementById("logoutBtn").onclick = () => {
    localStorage.removeItem("jwt_token");
    currentUser = null;
    document.getElementById("loginBtn").style.display = "inline-block";
    document.getElementById("logoutBtn").style.display = "none";
    document.getElementById("loggedInAs").textContent = "";
    alert("You have been logged out successfully");
    
    // Fetch all incidents after logout
    fetchIncidents();
  };

  document.getElementById("submitBtn").onclick = async () => {
    const title = document.getElementById("title").value.trim();
    const desc = document.getElementById("description").value.trim();
    const cat = document.getElementById("categorySelect").value;
    if (!title || !desc) return alert("Please enter title and description");
    await submitIncident(title, desc, cat);
  };

  document.getElementById("allBtn").onclick = fetchIncidents;
  document.getElementById("myBtn").onclick = fetchMyIncidents;
  
  // Check login status on page load
  const token = localStorage.getItem("jwt_token");
  if (token) {
    document.getElementById("loginBtn").style.display = "none";
    document.getElementById("logoutBtn").style.display = "inline-block";
    // We can't get user info without an API call, so just show generic message
    document.getElementById("loggedInAs").textContent = "Logged in";
  }
}

// Try to initialize when deviceready fires (for mobile)
document.addEventListener("deviceready", initializeApp, false);

// Also initialize when DOM is loaded (for browser)
document.addEventListener("DOMContentLoaded", function() {
  // Small delay to ensure elements are available
  setTimeout(initializeApp, 100);
}, false);

// Fallback: if neither event fires properly, try after window load
window.addEventListener("load", function() {
  setTimeout(initializeApp, 200);
}, false);
