// popup.js

async function loadBrandDatabase() {
  const url = chrome.runtime.getURL("data/brands.json");
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to load brands database");
  }
  return res.json();
}

function percentToLetter(pct) {
  if (pct >= 85) return "A";
  if (pct >= 70) return "B";
  if (pct >= 55) return "C";
  if (pct >= 40) return "D";
  return "F";
}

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
      totalPct += (s.score / s.outOf) * 100;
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

function detectBrandFromUrl(url) {
  try {
    const u = new URL(url);
    const hostname = u.hostname.toLowerCase();

    if (hostname.endsWith("zara.com")) return "zara";
    if (hostname.endsWith("hm.com")) return "hm";
    if (hostname.endsWith("nike.com")) return "nike";
    if (hostname.endsWith("patagonia.com")) return "patagonia";
    if (hostname.endsWith("everlane.com")) return "everlane";
    if (hostname.endsWith("thereformation.com")) return "reformation";

    return null;
  } catch (e) {
    return null;
  }
}

function renderCurrentBrand(brandKey, db) {
  const el = document.getElementById("current-brand-body");

  if (!brandKey) {
    el.textContent = "No supported fashion brand detected on this tab.";
    return;
  }

  const brandData = db[brandKey];
  if (!brandData) {
    el.textContent = `Brand "${brandKey}" not found in database.`;
    return;
  }

  const grade = computeBrandGrade(brandData);
  const breakdown = brandData.breakdown || {};

  el.innerHTML = `
    <div><strong>${brandData.displayName || brandKey}</strong> — <span>${grade.letter}</span> <span style="color:#6b7280;">(${grade.sourceCount} source${grade.sourceCount === 1 ? "" : "s"})</span></div>
    <div style="margin-top:4px; color:#374151;">
      ${breakdown.planet ? `🌍 Planet: <strong>${breakdown.planet}</strong><br>` : ""}
      ${breakdown.people ? `👥 People: <strong>${breakdown.people}</strong><br>` : ""}
      ${breakdown.animals ? `🐾 Animals: <strong>${breakdown.animals}</strong><br>` : ""}
    </div>
  `;
}

function renderBrandList(db) {
  const listEl = document.getElementById("brand-list");
  const searchInput = document.getElementById("brand-search");

  const brands = Object.entries(db).map(([key, data]) => ({
    key,
    name: data.displayName || key,
    grade: computeBrandGrade(data)
  }));

  function updateList(filterText) {
    listEl.innerHTML = "";

    const normalizedFilter = (filterText || "").toLowerCase();

    brands
      .filter((b) => b.name.toLowerCase().includes(normalizedFilter))
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((b) => {
        const li = document.createElement("li");

        const nameSpan = document.createElement("span");
        nameSpan.className = "brand-name";
        nameSpan.textContent = b.name;

        const gradeSpan = document.createElement("span");
        gradeSpan.className = "brand-grade";
        gradeSpan.textContent = b.grade.letter;

        li.appendChild(nameSpan);
        li.appendChild(gradeSpan);
        listEl.appendChild(li);
      });
  }

  updateList("");

  searchInput.addEventListener("input", () => {
    updateList(searchInput.value);
  });
}

(async function initPopup() {
  try {
    const db = await loadBrandDatabase();

    // Get active tab URL
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      const url = tab?.url || "";
      const brandKey = detectBrandFromUrl(url);
      renderCurrentBrand(brandKey, db);
    });

    renderBrandList(db);

    const methodologyLink = document.getElementById("methodology-link");
    methodologyLink.addEventListener("click", (e) => {
      e.preventDefault();
      alert(
        "Methodology (draft):\n\n" +
        "• Aggregate scores from sources like Good On You, Fashion Transparency Index, B Corp, etc.\n" +
        "• Normalize each source to 0–100%.\n" +
        "• Average available scores.\n" +
        "• Map the average to an A–F grade.\n" +
        "• Show breakdown (planet/people/animals) when available."
      );
    });
  } catch (err) {
    console.error("[EthicsCheck Popup] Error:", err);
    const el = document.getElementById("current-brand-body");
    if (el) el.textContent = "Error loading data.";
  }
})();
