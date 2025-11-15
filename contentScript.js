// contentScript.js

// Simple mapping from hostname to brand key in brands.json
function detectBrandFromHostname(hostname) {
  hostname = hostname.toLowerCase();

  if (hostname.endsWith("zara.com")) return "zara";
  if (hostname.endsWith("hm.com")) return "hm";
  if (hostname.endsWith("nike.com")) return "nike";
  if (hostname.endsWith("patagonia.com")) return "patagonia";
  if (hostname.endsWith("everlane.com")) return "everlane";
  if (hostname.endsWith("thereformation.com")) return "reformation";

  return null;
}

// Load JSON database bundled with the extension
async function loadBrandDatabase() {
  const url = chrome.runtime.getURL("data/brands.json");
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to load brands database");
  }
  return res.json();
}

// Normalize 0–100% → letter grade
function percentToLetter(pct) {
  if (pct >= 85) return "A";
  if (pct >= 70) return "B";
  if (pct >= 55) return "C";
  if (pct >= 40) return "D";
  return "F";
}

// Compute overall grade from all numeric sources
function computeBrandGrade(brandData) {
  const sources = brandData.sources || {};
  const keys = Object.keys(sources);

  if (keys.length === 0) {
    return {
      percent: null,
      letter: "N/A",
      sourceCount: 0
    };
  }

  let totalPct = 0;

  for (const key of keys) {
    const s = sources[key];
    if (typeof s.score === "number" && typeof s.outOf === "number" && s.outOf > 0) {
      const pct = (s.score / s.outOf) * 100;
      totalPct += pct;
    }
  }

  const sourceCount = keys.length;
  const avgPct = totalPct / sourceCount;
  const letter = percentToLetter(avgPct);

  return {
    percent: avgPct,
    letter,
    sourceCount
  };
}

// Build and inject the UI widget
function injectRatingWidget(brandKey, brandData, db) {
  if (document.getElementById("ethicscheck-widget")) {
    return; // already injected
  }

  const gradeInfo = computeBrandGrade(brandData);

  // Prepare alternatives list with their grades
  const alternatives = (brandData.alternatives || [])
    .map((altKey) => {
      const altData = db[altKey];
      if (!altData) return null;
      const altGrade = computeBrandGrade(altData);
      return {
        key: altKey,
        name: altData.displayName || altKey,
        grade: altGrade.letter
      };
    })
    .filter(Boolean);

  const breakdown = brandData.breakdown || {};

  const container = document.createElement("div");
  container.id = "ethicscheck-widget";

  // Basic styling via JS to avoid extra CSS file
  Object.assign(container.style, {
    position: "fixed",
    bottom: "16px",
    right: "16px",
    zIndex: "999999",
    background: "#ffffff",
    borderRadius: "12px",
    boxShadow: "0 4px 16px rgba(0, 0, 0, 0.15)",
    padding: "12px 14px",
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
    fontSize: "13px",
    maxWidth: "260px",
    color: "#111827"
  });

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
      <div style="font-weight:600; font-size:13px;">🌍 EthicsCheck</div>
      <button id="ec-close" style="
        border:none;
        background:transparent;
        cursor:pointer;
        font-size:14px;
        line-height:1;
        padding:0;
        color:#6b7280;
      " aria-label="Close">✕</button>
    </div>

    <div style="margin-bottom:8px;">
      <div style="font-weight:600;">${brandData.displayName || brandKey}: 
        <span style="font-size:14px;">${gradeInfo.letter}</span>
        <span style="color:#6b7280; font-weight:400;">(${gradeInfo.sourceCount} source${gradeInfo.sourceCount === 1 ? "" : "s"})</span>
      </div>
    </div>

    <div style="margin-bottom:8px; color:#374151;">
      ${breakdown.planet ? `🌍 Planet: <strong>${breakdown.planet}</strong><br>` : ""}
      ${breakdown.people ? `👥 People: <strong>${breakdown.people}</strong><br>` : ""}
      ${breakdown.animals ? `🐾 Animals: <strong>${breakdown.animals}</strong><br>` : ""}
    </div>

    ${
      alternatives.length
        ? `<div style="margin-bottom:8px;">
             <div style="font-weight:600; margin-bottom:4px;">Better alternatives:</div>
             <ul style="margin:0; padding-left:18px; color:#374151;">
               ${alternatives
                 .map(
                   (alt) =>
                     `<li>${alt.name} (${alt.grade})</li>`
                 )
                 .join("")}
             </ul>
           </div>`
        : ""
    }

    <button id="ec-toggle-details" style="
      margin-top:4px;
      border:none;
      background:#111827;
      color:white;
      border-radius:999px;
      padding:6px 10px;
      font-size:12px;
      cursor:pointer;
    ">
      View full report
    </button>

    <div id="ec-details" style="display:none; margin-top:8px; border-top:1px solid #e5e7eb; padding-top:6px; font-size:12px; color:#4b5563;">
      <div style="font-weight:600; margin-bottom:4px;">Sources</div>
      <ul style="margin:0; padding-left:16px;">
        ${Object.entries(brandData.sources || {})
          .map(([key, s]) => {
            const label = key
              .replace(/([A-Z])/g, " $1")
              .replace(/^./, (c) => c.toUpperCase());
            return `<li>
              ${label}: ${s.score}/${s.outOf}
              ${s.url ? ` – <a href="${s.url}" target="_blank" rel="noopener noreferrer">link</a>` : ""}
            </li>`;
          })
          .join("")}
      </ul>
      <div style="margin-top:6px; font-size:11px; color:#6b7280;">
        Method: normalize each source to 0–100%, average, then map to A–F.
      </div>
    </div>
  `;

  document.body.appendChild(container);

  const closeBtn = container.querySelector("#ec-close");
  const toggleBtn = container.querySelector("#ec-toggle-details");
  const detailsEl = container.querySelector("#ec-details");

  closeBtn.addEventListener("click", () => {
    container.remove();
  });

  toggleBtn.addEventListener("click", () => {
    const isHidden = detailsEl.style.display === "none";
    detailsEl.style.display = isHidden ? "block" : "none";
    toggleBtn.textContent = isHidden ? "Hide report" : "View full report";
  });
}

// Main
(async function main() {
  try {
    const hostname = window.location.hostname;
    const brandKey = detectBrandFromHostname(hostname);

    if (!brandKey) {
      return; // unsupported site for now
    }

    const db = await loadBrandDatabase();
    const brandData = db[brandKey];

    if (!brandData) {
      return;
    }

    injectRatingWidget(brandKey, brandData, db);
  } catch (err) {
    // fail silently in production; you can console.log while debugging
    console.error("[EthicsCheck] Error:", err);
  }
})();
