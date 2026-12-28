// The page the race runs in (race.html): loads the web build from its own server and starts it. The build reads what
// to join from the page's address, so the view writes it there as the build's own page would have it.
import { HIGHWAY } from "./config.js";
import { markSeen } from "./prefs.js";
import { scope, setLanguage } from "../../i18n.js";

const { t } = scope("highway"), $ = id => document.getElementById(id), at = path => HIGHWAY.web + path;

// ?mute, for tests: every audio context the game makes is held, so nothing is heard whatever it plays.
if (new URLSearchParams(location.search).has("mute")) {
  const Real = globalThis.AudioContext;
  Real.prototype.resume = async () => {};
  globalThis.AudioContext = globalThis.webkitAudioContext = class extends Real { constructor(...a) { super(...a); this.suspend(); } };
}

const ready = markSeen();   // the game reads what it remembers as it starts

async function failed(e) {
  console.warn("The High Way", e);
  try { await setLanguage(parent.document.documentElement.lang); } catch {}
  $("message").textContent = t("The race couldn't start. Leave the game and try again, or try another browser.");
  $("message").hidden = false;
}
function start() {
  createUnityInstance($("unity-canvas"), {
    arguments: [],
    dataUrl: at("Build/Web.data.unityweb"), frameworkUrl: at("Build/Web.framework.js.unityweb"), codeUrl: at("Build/Web.wasm.unityweb"),
    streamingAssetsUrl: at("StreamingAssets"),
    companyName: "Group5", productName: "The HighWay", productVersion: "0.1",   // where the build keeps its settings
    showBanner: (text, type) => type === "error" ? failed(text) : console.warn(text),
  }, part => { $("fill").style.width = 100 * part + "%"; }).then(() => {
    $("loading").style.opacity = 0;
    setTimeout(() => $("loading").remove(), 400);
    $("unity-canvas").focus();
  }).catch(failed);
}

$("logo").src = at("TemplateData/logo.png");
const loader = document.createElement("script");
loader.src = at("Build/Web.loader.js");
loader.crossOrigin = "anonymous";
loader.onload = () => ready.then(start);
// A server that doesn't let this page have the files still has a page of its own; only phones can't drive there.
loader.onerror = () => location.replace(at("index.html") + location.search);
document.head.append(loader);
