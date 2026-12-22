// The race setup in the hub's lobby, after the game's own: the car on its turntable with how it
// drives, the map of the very track the race will be on, and a row to step through for the rest.
// Everyone sees it; only the host's has the buttons.
import { SETTINGS, raceOf } from "./rules.js";
import { CARS, MAPS } from "./catalogue.js";
import { climbOf } from "./land.js";
import { drawTrack } from "./track-map.js";
import { carViewer } from "./car-view.js";
import { el } from "../../utils.js";

const RATINGS = ["Speed", "Acceleration", "Handling", "Grip", "Brakes", "Off-road"];
const SEGMENTS = 10;
const FEATURES = { figure8: () => "figure 8", bridge: n => n > 1 ? `${n} bridges` : "bridge", hairpin: n => n > 1 ? `${n} hairpins` : "hairpin",
  chicane: n => n > 1 ? `${n} chicanes` : "chicane", esses: () => "esses" };

let ui = null, viewer = null, ctx = null, st = null, drawn = "";
const entry = key => SETTINGS.find(d => d.key === key);

// Steps a setting through its options, round the ends.
function step(key, by) {
  const options = entry(key).options(2), i = Math.max(0, options.findIndex(([v]) => v === st[key]));
  ctx.set(key, options[(i + by + options.length) % options.length][0]);
}
function button(cls, text, label, act) {
  const b = el("button", cls, text);
  b.type = "button"; b.setAttribute("aria-label", label);
  b.addEventListener("click", act);
  return b;
}
const arrows = (key, what) => [button("hws-arrow", "‹", `Previous ${what}`, () => step(key, -1)), button("hws-arrow", "›", `Next ${what}`, () => step(key, 1))];

// The game's rule for lettering in a car's paint: lightened until it reads on the dark panel.
function nameColour(paint) {
  const grey = paint[0] * .299 + paint[1] * .587 + paint[2] * .114, t = Math.max(.15, (.5 - grey) / (1 - grey));
  return `rgb(${paint.map(v => Math.round((v + (1 - v) * t) * 255)).join(" ")})`;
}

// The packed tracks of a type and size, loaded once each.
const files = new Map();
function tracksOf(race) {
  const name = [race.track, race.size, ...(race.track === "climb" ? [race.hills] : [])].join("-");
  if (!files.has(name)) files.set(name, fetch(new URL(`./tracks/${name}.json`, import.meta.url)).then(r => { if (!r.ok) throw new Error(name); return r.json(); })
    .catch(e => { files.delete(name); throw e; }));
  return files.get(name);
}

async function showTrack(race, map) {
  const key = [race.track, race.size, race.hills, map].join();
  if (drawn === key) return;
  drawn = key;
  ui.map.classList.add("loading");
  try {
    const track = (await tracksOf(race))[map];
    if (drawn !== key) return;
    drawTrack(ui.map, track, race.hills);
    ui.facts.textContent = [`${(track.length / 1000).toFixed(1)} km`, `${track.corners} corners`, `${climbOf(track, race.hills)} m climb`].join(" · ");
    ui.features.textContent = Object.entries(track.features).map(([k, n]) => FEATURES[k](n)).join(", ");
    ui.map.classList.remove("loading");
  } catch {
    if (drawn !== key) return;
    drawn = "";
    ui.facts.textContent = "Couldn't load the map."; ui.features.textContent = "";
  }
}

export const setup = {
  mount(box, c) {
    ctx = c; drawn = "";
    viewer ??= carViewer();
    viewer.canvas.className = "hws-car";
    ui = { rows: new Map(), car: el("div", "hws-name"), top: el("div", "hws-dim"), blurb: el("p", "hws-blurb"), bars: [],
      map: el("canvas", "hws-map"), track: el("div", "hws-name"), facts: el("div", "hws-dim"), features: el("div", "hws-dim") };
    ui.map.width = ui.map.height = 640;
    const root = el("div", "hws" + (c.host ? " host" : "")), pick = (key, what, picture) => {
      const p = el("div", "hws-pick"), [back, on] = c.host ? arrows(key, what) : ["", ""];
      p.append(back, picture, on);
      return p;
    };

    const car = el("section", "hws-panel"), ratings = el("div", "hws-ratings");
    for (const name of RATINGS) {
      const bar = el("div", "hws-bar"), cells = Array.from({ length: SEGMENTS }, () => el("i"));
      bar.setAttribute("role", "img");
      bar.append(...cells);
      ui.bars.push({ name, bar, cells });
      ratings.append(el("span", null, name), bar);
    }
    car.append(pick("car", "car", viewer.canvas), ui.car, ui.top, ui.blurb, ratings);

    const track = el("section", "hws-panel");
    track.append(pick("map", "track", ui.map), ui.track, ui.facts, ui.features);

    const rows = el("section", "hws-rows");
    for (const d of SETTINGS.filter(d => !d.shown)) {
      const row = el("div", "hws-row"), icon = el("span", "hws-icon"), value = el("output", "hws-value");
      icon.innerHTML = d.icon;
      row.append(icon, el("span", "hws-label", d.label));
      if (c.host) row.append(button("hws-step", "−", `${d.label}: previous`, () => step(d.key, -1)), value, button("hws-step", "+", `${d.label}: next`, () => step(d.key, 1)));
      else row.append(value);
      ui.rows.set(d.key, { d, row, value });
      rows.append(row);
    }
    root.append(el("h3", "hws-title", "Race setup"), car, track, rows);
    box.replaceChildren(root);
  },

  render(settings, c) {
    ctx = c; st = settings;
    const race = raceOf(st), car = CARS.find(x => x.id === race.car), map = MAPS[st.map] ? st.map : 0;
    ui.car.textContent = car.name; ui.car.style.color = nameColour(car.paint);
    ui.top.textContent = `Top ${car.kmh} km/h`;
    ui.blurb.textContent = car.blurb;
    ui.bars.forEach(({ name, bar, cells }, i) => {
      const on = Math.min(SEGMENTS, Math.max(1, Math.round(1 + car.ratings[i] * (SEGMENTS - 1))));
      cells.forEach((cell, k) => cell.classList.toggle("on", k < on));
      bar.setAttribute("aria-label", `${name}: ${on} out of ${SEGMENTS}`);
    });
    viewer.canvas.setAttribute("aria-label", `The ${car.name}, turning`);
    viewer.show(car.id, car.paint).catch(() => {});
    ui.track.textContent = MAPS[map].name;
    ui.map.setAttribute("aria-label", `Map of ${MAPS[map].name}`);
    showTrack(race, map);
    for (const { d, row, value } of ui.rows.values()) {
      row.hidden = !!d.hidden?.(st);
      value.textContent = (d.options(2).find(([v]) => v === st[d.key]) || d.options(2).find(([v]) => v === d.def))[1];
    }
  },
};
