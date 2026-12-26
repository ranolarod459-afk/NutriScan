import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, BarChart3, BookOpen, Camera, Check, ChevronRight,
  CircleHelp, CloudOff, Download, ExternalLink, FlaskConical, Github, Info,
  Leaf, Menu, Plus, ScanLine, Settings2, ShieldCheck, SlidersHorizontal,
  Wifi, WifiOff, X,
} from "lucide-react";
import type { MutableRefObject } from "react";
import Field from "./components/Field";
import ResultCard from "./components/ResultCard";
import {
  aminoAcidFields, calculateScopes, emptyAminoAcids, emptyNutrients, scopeCatalog,
} from "./lib/computations";
import { extractNutrition } from "./lib/ocr";
import {
  compareNutrients, nutrientsFromOpenFoodFacts, searchOpenFoodFacts,
} from "./lib/openFoodFacts";
import {
  getVerificationLimitStatus, VerificationLimitReachedError, VERIFICATION_LIMIT,
  type VerificationLimitStatus,
} from "./lib/verificationLimit";
import type { AminoAcidKey, InputMode, NutrientKey, NutritionInput, OpenFoodFactsProduct, ServingUnit } from "./types";

type Step = "home" | "input" | "capture" | "review" | "scopes" | "verify" | "results" | "about" | "download";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const fieldDefs: { key: NutrientKey; label: string; unit: string; placeholder?: string }[] = [
  { key: "energyKcal", label: "Energy", unit: "kcal" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "fat", label: "Total fat", unit: "g" },
  { key: "carbohydrates", label: "Total carbohydrate", unit: "g" },
  { key: "fiber", label: "Dietary fiber", unit: "g" },
  { key: "sugars", label: "Total sugars", unit: "g" },
  { key: "sodium", label: "Sodium", unit: "mg" },
  { key: "saturatedFat", label: "Saturated fat", unit: "g" },
  { key: "transFat", label: "Trans fat", unit: "g" },
  { key: "monounsaturatedFat", label: "Monounsaturated fat", unit: "g" },
  { key: "polyunsaturatedFat", label: "Polyunsaturated fat", unit: "g" },
];

const initialInput = (): NutritionInput => ({
  productName: "",
  barcode: "",
  servingSize: 100,
  servingUnit: "g",
  nutrients: emptyNutrients(),
  aminoAcids: emptyAminoAcids(),
});
const defaultScopes = ["macros", "energy", "conversion", "macro-ratio"];
const stepLabels = ["Input", "Scopes", "Verify", "Results"];
const titleForStep: Record<Exclude<Step, "home">, string> = {
  input: "Manual Entry",
  capture: "Scan Nutrition Label",
  review: "Review Scanned Values",
  scopes: "Select Scopes",
  verify: "Online Verification",
  results: "Composition Results",
  about: "About NutriScan",
  download: "Download NutriScan",
};

function numericValue(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validateInput(input: NutritionInput): string | null {
  if (input.servingSize <= 0) return "Enter a serving size greater than zero.";
  if (Object.values(input.nutrients).some((value) => value !== null && value < 0)
    || Object.values(input.aminoAcids).some((value) => value !== null && value < 0)) {
    return "Nutrition values cannot be negative.";
  }
  if (!Object.values(input.nutrients).some((value) => value !== null)
    && !Object.values(input.aminoAcids).some((value) => value !== null)) {
    return "Enter or scan at least one nutrition value before continuing.";
  }
  return null;
}

function App() {
  const [step, setStep] = useState<Step>("home");
  const [mode, setMode] = useState<InputMode>("product");
  const [input, setInput] = useState<NutritionInput>(initialInput);
  const [selectedScopes, setSelectedScopes] = useState<string[]>(defaultScopes);
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const [ocrMessage, setOcrMessage] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [inputError, setInputError] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationError, setVerificationError] = useState("");
  const [verificationLimit, setVerificationLimit] = useState<VerificationLimitStatus>({
    remaining: VERIFICATION_LIMIT,
    retryAfterMs: 0,
  });
  const [verificationLimitError, setVerificationLimitError] = useState("");
  const [matches, setMatches] = useState<OpenFoodFactsProduct[]>([]);
  const [matchedProduct, setMatchedProduct] = useState<OpenFoodFactsProduct | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  function refreshVerificationLimit() {
    try {
      setVerificationLimit(getVerificationLimitStatus());
      setVerificationLimitError("");
    } catch (error) {
      setVerificationLimitError(error instanceof Error
        ? error.message
        : "Browser storage is unavailable, so verification limits cannot be enforced.");
    }
  }

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    refreshVerificationLimit();
    const interval = window.setInterval(refreshVerificationLimit, 1000);
    window.addEventListener("storage", refreshVerificationLimit);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("storage", refreshVerificationLimit);
    };
  }, []);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    setIsInstalled(standalone);
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      setInstallMessage("");
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const results = useMemo(() => calculateScopes(input, selectedScopes), [input, selectedScopes]);
  const currentStepIndex = step === "capture" || step === "input" || step === "review" ? 0
    : step === "scopes" ? 1
      : step === "verify" ? 2
        : step === "results" ? (mode === "product" ? 3 : 2) : -1;

  function updateInput<K extends keyof NutritionInput>(key: K, value: NutritionInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
  }

  function updateNutrient(key: NutrientKey, value: string) {
    setInput((current) => ({
      ...current,
      nutrients: { ...current.nutrients, [key]: numericValue(value) },
    }));
  }

  function updateAminoAcid(key: AminoAcidKey, value: string) {
    setInput((current) => ({
      ...current,
      aminoAcids: { ...current.aminoAcids, [key]: numericValue(value) },
    }));
  }

  function begin(modeChoice: InputMode, destination: "input" | "capture" = "input") {
    setMode(modeChoice);
    setInput(initialInput());
    setSelectedScopes(defaultScopes);
    setMatches([]);
    setMatchedProduct(null);
    setVerificationError("");
    setVerificationMessage("");
    setOcrMessage("");
    setInputError("");
    setStep(destination);
  }

  function continueFromInput() {
    const error = validateInput(input);
    if (error) {
      setInputError(error);
      return;
    }
    setInputError("");
    setOcrMessage("");
    setStep("scopes");
  }

  function confirmReview() {
    const error = validateInput(input);
    if (error) {
      setInputError(error);
      return;
    }
    setInputError("");
    setStep("scopes");
  }

  async function handleImage(file: Blob | undefined) {
    if (!file) return;
    setBusy(true);
    setOcrMessage("");
    setOcrText("");
    try {
      const extraction = await extractNutrition(file);
      setOcrText(extraction.text);
      setInput((current) => ({
        ...current,
        servingSize: extraction.servingSize ?? current.servingSize,
        nutrients: { ...current.nutrients, ...extraction.nutrients },
        servingUnit: extraction.servingUnit ?? current.servingUnit,
      }));
      const count = Object.values(extraction.nutrients).filter((value) => value !== null).length;
      setOcrMessage(count
        ? `${count} values found. Review and correct every value before continuing.`
        : extraction.text
          ? "No usable nutrition values were recognized. Review the detected text or enter values manually."
          : "No text was detected. Try a clearer photo or enter values manually.");
      setStep("review");
    } catch (error) {
      setInput((current) => ({ ...current, nutrients: emptyNutrients() }));
      setOcrMessage(error instanceof Error
        ? `${error.message} You can enter values manually below.`
        : "OCR could not read this image. Enter values manually below.");
      setStep("review");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function verifyProduct() {
    setVerificationError("");
    setVerificationMessage("");
    setMatches([]);
    setMatchedProduct(null);
    if (!online) {
      setVerificationError("Verification needs an internet connection. It will be available again when you are online.");
      return;
    }
    if (!input.barcode.trim() && !input.productName.trim()) {
      setVerificationError("Enter a product name or barcode to search Open Food Facts.");
      return;
    }
    setBusy(true);
    try {
      const products = await searchOpenFoodFacts(input.productName, input.barcode);
      if (!products.length) {
        setVerificationMessage("No matching products found. You can continue with your entered values.");
        return;
      }
      setMatches(products);
      setMatchedProduct(products[0]);
      setVerificationMessage(products.length > 1 ? `${products.length} possible matches. Choose the closest product.` : "Reference data found.");
    } catch (error) {
      if (!(error instanceof VerificationLimitReachedError)) {
        setVerificationError(error instanceof Error ? error.message : "Could not reach Open Food Facts. Try again when online.");
      }
    } finally {
      setBusy(false);
      refreshVerificationLimit();
    }
  }

  function navigateBack() {
    if (step === "input" || step === "capture") setStep("home");
    else if (step === "review") setStep("capture");
    else if (step === "scopes") setStep("input");
    else if (step === "verify") setStep("scopes");
    else if (step === "results") setStep(mode === "product" ? "verify" : "scopes");
  }

  function continueAfterScopes() {
    if (selectedScopes.length === 0) return;
    if (mode === "product") setStep("verify");
    else setStep("results");
  }

  function startAnother() {
    setInput(initialInput());
    setMatchedProduct(null);
    setMatches([]);
    setStep("home");
  }

  function navigateTo(page: "about" | "download") {
    setInstallMessage("");
    setMobileMenuOpen(false);
    setStep(page);
  }

  async function installApp() {
    setInstallMessage("");
    if (!installPrompt) {
      document.getElementById("installation-instructions")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setInstallMessage("This browser does not offer one-tap installation here. Follow the steps below for your device.");
      return;
    }
    try {
      const promptEvent = installPrompt;
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") {
        setInstallMessage("NutriScan is being added to your device.");
      } else {
        setInstallMessage("Installation was cancelled. You can try again or follow the manual steps below.");
      }
    } catch (error) {
      console.error("NutriScan install prompt failed", error);
      setInstallMessage("The install prompt could not be opened. Follow the manual steps below for your device.");
    }
  }

  const workflowStep = !["home", "about", "download"].includes(step);

  return (
    <div className="app-shell">
      <aside className="desktop-sidebar">
        <button className="brand-lockup" onClick={() => setStep("home")} aria-label="NutriScan home">
          <span className="brand-mark"><ScanLine size={24} /></span>
          <span><strong>NutriScan</strong><small>Food science, made clear</small></span>
        </button>
        <div className="side-nav-label">WORKSPACE</div>
        <button className={`side-nav-item ${step === "home" ? "active" : ""}`} onClick={() => setStep("home")}><BarChart3 size={18} /> Overview</button>
        <button className={`side-nav-item ${step !== "home" ? "active" : ""}`} onClick={() => setStep("input")}><FlaskConical size={18} /> Calculator</button>
        <div className="sidebar-note">
          <span className="leaf-icon"><Leaf size={18} /></span>
          <strong>Built for curious minds</strong>
          <p>Explore what's inside, one label at a time.</p>
        </div>
        <div className="sidebar-bottom">
          <span className={`connection-dot ${online ? "online" : ""}`} />
          <span>{online ? "Online" : "Offline mode"}</span>
          <button className="icon-button compact" aria-label="Settings"><Settings2 size={18} /></button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <button className="brand-lockup mobile-brand" onClick={() => setStep("home")} aria-label="NutriScan home">
            <span className="brand-mark"><ScanLine size={22} /></span>
            <strong>NutriScan</strong>
          </button>
          <div className="topbar-spacer" />
          <div className={`network-status ${online ? "connected" : "disconnected"}`} role="status" aria-live="polite">
            {online ? <Wifi size={16} /> : <WifiOff size={16} />}
            <span>{online ? "Online" : "Offline"}</span>
          </div>
          <button
            className="icon-button menu-button"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls="app-menu"
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          {mobileMenuOpen && (
            <div className="app-menu" id="app-menu" role="menu">
              <button role="menuitem" onClick={() => navigateTo("about")}><Info size={17} /> About NutriScan</button>
              <button role="menuitem" onClick={() => navigateTo("download")}><Download size={17} /> Download app</button>
            </div>
          )}
        </header>

        {!online && (
          <div className="offline-banner" role="status">
            <CloudOff size={17} />
            <span>Offline — calculations and saved app assets still work. Product verification is unavailable.</span>
          </div>
        )}

        <main className={`main-content ${step === "home" ? "main-home" : ""} ${step === "about" || step === "download" ? "main-info" : ""}`}>
          {step === "home" ? (
            <HomeScreen
              online={online}
              mode={mode}
              onModeChange={setMode}
              onStart={(chosenMode) => begin(chosenMode)}
              onCapture={(chosenMode) => begin(chosenMode, "capture")}
            />
          ) : step === "about" ? (
            <AboutScreen onBack={() => setStep("home")} />
          ) : step === "download" ? (
            <DownloadScreen
              canInstall={installPrompt !== null}
              installed={isInstalled}
              message={installMessage}
              onBack={() => setStep("home")}
              onInstall={() => void installApp()}
            />
          ) : (
            <>
              <div className="page-topline">
                <button className="back-button" onClick={navigateBack} aria-label="Go back"><ArrowLeft size={19} /></button>
                <div className="page-title">
                  <h1>{titleForStep[step]}</h1>
                  <p>{stepSubtitle(step, mode, input.productName)}</p>
                </div>
                {step === "scopes" && <span className="badge badge-yellow count-badge">{selectedScopes.length} selected</span>}
                {step === "results" && <span className="badge badge-green">{mode === "product" && matchedProduct ? "Reference added" : "Ready"}</span>}
              </div>
              {step !== "results" && <Progress current={currentStepIndex} mode={mode} reviewing={step === "review"} />}
              {inputError && <div className="inline-alert warning form-error" role="alert">{inputError}</div>}
              {step === "input" && (
                <NutritionForm
                  mode={mode}
                  input={input}
                  onUpdateInput={updateInput}
                  onUpdateNutrient={updateNutrient}
                  onUpdateAmino={updateAminoAcid}
                />
              )}
              {step === "capture" && (
                <CaptureScreen
                  busy={busy}
                  message={ocrMessage}
                  fileInput={fileInput}
                  onFile={(file) => void handleImage(file)}
                  onManual={() => { setOcrMessage(""); setStep("input"); }}
                />
              )}
              {step === "review" && (
                <ReviewScreen
                  input={input}
                  mode={mode}
                  message={ocrMessage}
                  text={ocrText}
                  onUpdateNutrient={updateNutrient}
                  onUpdateInput={updateInput}
                  onUpdateAmino={updateAminoAcid}
                />
              )}
              {step === "scopes" && (
                <ScopeScreen selected={selectedScopes} onChange={setSelectedScopes} />
              )}
              {step === "verify" && (
                <VerifyScreen
                  input={input}
                  online={online}
                  busy={busy}
                  matches={matches}
                  matchedProduct={matchedProduct}
                  message={verificationMessage}
                  error={verificationError}
                  limitStatus={verificationLimit}
                  limitError={verificationLimitError}
                  onSelect={setMatchedProduct}
                  onVerify={() => void verifyProduct()}
                />
              )}
              {step === "results" && (
                <ResultsScreen
                  results={results}
                  input={input}
                  mode={mode}
                  matchedProduct={matchedProduct}
                  onEdit={() => setStep("input")}
                  onNew={startAnother}
                />
              )}
            </>
          )}
        </main>

        {workflowStep && step !== "capture" && (
          <footer className="action-footer">
            {step === "input" && (
              <button className="button button-primary" onClick={continueFromInput}>Continue to scopes <ArrowRight size={18} /></button>
            )}
            {step === "review" && (
              <button className="button button-primary" onClick={confirmReview}>Confirm values <ArrowRight size={18} /></button>
            )}
            {step === "scopes" && (
              <button className="button button-primary" disabled={!selectedScopes.length} onClick={continueAfterScopes}>
                {mode === "product" ? "Continue to verification" : "Compute selected"} <ArrowRight size={18} />
              </button>
            )}
            {step === "verify" && (
              <>
                <button className="button button-primary" onClick={() => setStep("results")}>View computed results <ArrowRight size={18} /></button>
                <button className="button button-quiet" onClick={() => setStep("results")}>Skip verification and continue</button>
              </>
            )}
            {step === "results" && (
              <button className="button button-primary" onClick={startAnother}><Plus size={18} /> New calculation</button>
            )}
          </footer>
        )}

        <nav className="mobile-bottom-nav" aria-label="Primary navigation">
          <button className={step === "home" ? "selected" : ""} onClick={() => setStep("home")}><BarChart3 size={19} /><span>Home</span></button>
          <button className={step !== "home" ? "selected" : ""} onClick={() => setStep("input")}><FlaskConical size={19} /><span>Calculator</span></button>
          <button onClick={() => setStep("scopes")}><SlidersHorizontal size={19} /><span>Scopes</span></button>
          <button onClick={() => setStep("results")}><BookOpen size={19} /><span>Results</span></button>
        </nav>
      </div>
    </div>
  );
}

function stepSubtitle(step: Step, mode: InputMode, productName: string): string {
  const modeText = mode === "product" ? "Product Mode" : "Pure Computation Mode";
  if (step === "input") return `Step 1 of 4 · ${modeText}`;
  if (step === "capture") return `${modeText} · On-device OCR`;
  if (step === "review") return `Step 1 of 4 · OCR review`;
  if (step === "scopes") return `Step 2 of 4 · Choose metrics`;
  if (step === "verify") return `Step 3 of 4 · Reference comparison`;
  if (step === "results") return `${productName || inputNameFallback(mode)} · ${modeText}`;
  return "";
}

function inputNameFallback(mode: InputMode): string {
  return mode === "pure" ? "Nutrition values" : "Product composition";
}

function Progress({ current, mode, reviewing }: { current: number; mode: InputMode; reviewing: boolean }) {
  const shownSteps = mode === "pure" ? stepLabels.filter((label) => label !== "Verify") : stepLabels;
  return (
    <div className="progress-track" aria-label={`Step ${current + 1}`}>
      {shownSteps.map((label, index) => {
        const position = index;
        const visibleLabel = index === 0 && reviewing ? "Review" : label;
        return (
          <div className={`progress-step ${position < current ? "complete" : ""} ${position === current ? "current" : ""}`} key={label}>
            <span className="progress-dot">{position < current ? <Check size={12} /> : position + 1}</span>
            <span>{visibleLabel}</span>
          </div>
        );
      })}
    </div>
  );
}

function HomeScreen({
  online,
  mode,
  onModeChange,
  onStart,
  onCapture,
}: {
  online: boolean;
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  onStart: (mode: InputMode) => void;
  onCapture: (mode: InputMode) => void;
}) {
  return (
    <div className="home-layout">
      <section className="hero-section">
        <div className="hero-copy">
          <span className="eyebrow"><Leaf size={15} /> YOUR FOOD, UNDERSTOOD</span>
          <h1>Good food starts<br className="desktop-break" /> with knowing.</h1>
          <p>Scan a nutrition label or enter values to explore the science behind every serving.</p>
          <div className="hero-points">
            <span><Check size={15} /> Private by design</span>
            <span><Check size={15} /> Works offline</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-art-circle"><Leaf size={78} strokeWidth={1.3} /></div>
          <span className="hero-art-spark spark-one">✳</span>
          <span className="hero-art-spark spark-two">✳</span>
          <span className="hero-art-dot" />
        </div>
      </section>
      <section className="start-section">
        <div className="section-heading">
          <div><h2>Start a calculation</h2><p>Choose how you’d like to work.</p></div>
          <span className="step-count">01 <span>/ 04</span></span>
        </div>
        <div className="mode-grid">
          <button className={`mode-card ${mode === "product" ? "active" : ""}`} onClick={() => onModeChange("product")}>
            <span className="mode-icon"><ScanLine size={23} /></span>
            <span className="mode-text"><strong>Product mode</strong><small>Compare with Open Food Facts</small></span>
            <span className="radio-indicator">{mode === "product" && <span />}</span>
          </button>
          <button className={`mode-card ${mode === "pure" ? "active" : ""}`} onClick={() => onModeChange("pure")}>
            <span className="mode-icon muted-icon"><FlaskConical size={23} /></span>
            <span className="mode-text"><strong>Pure computation</strong><small>Work with values only</small></span>
            <span className="radio-indicator">{mode === "pure" && <span />}</span>
          </button>
        </div>
        <div className="entry-options">
          <button className="entry-card scan-entry" onClick={() => onCapture(mode)}>
            <span className="entry-icon"><Camera size={22} /></span>
            <span><strong>Scan a label</strong><small>Capture and read with on-device OCR</small></span>
            <ChevronRight size={19} />
          </button>
          <button className="entry-card" onClick={() => onStart(mode)}>
            <span className="entry-icon entry-icon-soft"><SlidersHorizontal size={21} /></span>
            <span><strong>Enter values manually</strong><small>Fill in a nutrition facts table</small></span>
            <ChevronRight size={19} />
          </button>
        </div>
        <div className="home-note">
          <span className="note-icon"><ShieldCheck size={18} /></span>
          <p>{online ? "Your label image stays on this device. Product lookups use Open Food Facts." : "You’re offline. Scanning and calculations still work; product lookup needs internet."}</p>
          <CircleHelp size={17} className="muted" />
        </div>
      </section>
    </div>
  );
}

function AboutScreen({ onBack }: { onBack: () => void }) {
  return (
    <div className="information-layout">
      <div className="page-topline">
        <button className="back-button" onClick={onBack} aria-label="Back to home"><ArrowLeft size={19} /></button>
        <div className="page-title">
          <h1>About NutriScan</h1>
          <p>Food science, made clear.</p>
        </div>
      </div>
      <section className="card about-hero">
        <span className="about-mark"><ScanLine size={27} /></span>
        <span className="eyebrow">NUTRITION LABELS, UNDERSTOOD</span>
        <h2>Turn a label into a learning tool.</h2>
        <p>NutriScan helps food technology students and curious eaters explore the nutritional composition behind everyday products.</p>
      </section>
      <section className="card about-details">
        <h2>What you can do</h2>
        <ul className="about-feature-list">
          <li><ScanLine size={18} /><span><strong>Scan or enter</strong><small>Read nutrition tables with on-device PaddleOCR or type values yourself.</small></span></li>
          <li><FlaskConical size={18} /><span><strong>Explore the calculations</strong><small>Choose food science scopes and reveal the formula and steps behind each result.</small></span></li>
          <li><Wifi size={18} /><span><strong>Work privately, even offline</strong><small>Calculations stay on your device. Optional product references use Open Food Facts when online.</small></span></li>
        </ul>
        <div className="about-note"><ShieldCheck size={18} /><span>Product comparisons are references for learning, not pass/fail assessments or medical advice.</span></div>
      </section>
      <section className="card about-author">
        <div className="author-mark"><Github size={22} /></div>
        <div className="author-copy"><span>MADE BY</span><strong>rodran</strong></div>
        <a className="button button-secondary" href="https://github.com/ranolarod459-afk" target="_blank" rel="noreferrer">
          GitHub profile <ExternalLink size={15} />
        </a>
      </section>
      <a className="repo-link" href="https://github.com/ranolarod459-afk/NutriScan" target="_blank" rel="noreferrer">
        View the NutriScan project on GitHub <ExternalLink size={14} />
      </a>
    </div>
  );
}

function DownloadScreen({
  canInstall,
  installed,
  message,
  onBack,
  onInstall,
}: {
  canInstall: boolean;
  installed: boolean;
  message: string;
  onBack: () => void;
  onInstall: () => void;
}) {
  const userAgent = navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(userAgent);
  const recommended = isAppleMobile ? "ios" : isAndroid ? "android" : "desktop";

  return (
    <div className="information-layout download-layout">
      <div className="page-topline">
        <button className="back-button" onClick={onBack} aria-label="Back to home"><ArrowLeft size={19} /></button>
        <div className="page-title">
          <h1>Download NutriScan</h1>
          <p>Add the app to your device for quick access.</p>
        </div>
        <span className={`badge ${installed ? "badge-green" : "badge-yellow"}`}>{installed ? "Installed" : "Installable PWA"}</span>
      </div>
      <section className="card install-card">
        <div className="install-icon"><Download size={26} /></div>
        <div className="install-copy">
          <h2>{installed ? "NutriScan is ready" : "Take NutriScan with you"}</h2>
          <p>Install the lightweight app experience from your browser. Your calculations work offline after the app is loaded.</p>
        </div>
        <button className="button button-primary install-button" disabled={installed} onClick={onInstall}>
          {installed ? <><Check size={18} /> Already installed</> : <><Download size={18} /> {canInstall ? "Install NutriScan" : "Install on this device"}</>}
        </button>
        {message && <p className="inline-alert success install-message" role="status">{message}</p>}
      </section>
      <section className="card install-instructions" id="installation-instructions">
        <div className="instructions-heading">
          <div><h2>Install manually</h2><p>If the install button is unavailable, use your browser menu.</p></div>
          <CircleHelp size={20} />
        </div>
        <div className="install-platforms">
          <article className={`platform-steps ${recommended === "android" ? "recommended" : ""}`}>
            <div className="platform-heading"><span className="platform-number">01</span><div><h3>Android</h3>{recommended === "android" && <span className="recommended-label">Recommended for your device</span>}</div></div>
            <ol><li>Open this page in Chrome.</li><li>Tap the menu <strong>⋮</strong> in the top corner.</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>, then confirm.</li></ol>
          </article>
          <article className={`platform-steps ${recommended === "ios" ? "recommended" : ""}`}>
            <div className="platform-heading"><span className="platform-number">02</span><div><h3>iPhone or iPad</h3>{recommended === "ios" && <span className="recommended-label">Recommended for your device</span>}</div></div>
            <ol><li>Open this page in Safari (not an in-app browser).</li><li>Tap <strong>Share</strong> <span aria-label="Share">□↑</span> and scroll the menu if needed.</li><li>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li></ol>
          </article>
          <article className={`platform-steps ${recommended === "desktop" ? "recommended" : ""}`}>
            <div className="platform-heading"><span className="platform-number">03</span><div><h3>Desktop</h3>{recommended === "desktop" && <span className="recommended-label">Recommended for your device</span>}</div></div>
            <ol><li>Open this page in Chrome or Edge.</li><li>Click the install icon in the address bar, or open the browser menu.</li><li>Choose <strong>Install NutriScan</strong> and confirm.</li></ol>
          </article>
        </div>
        <p className="secure-context-note"><ShieldCheck size={16} /> Installation requires a secure HTTPS connection. Camera scanning also needs camera permission.</p>
      </section>
    </div>
  );
}

function NutritionForm({
  mode,
  input,
  onUpdateInput,
  onUpdateNutrient,
  onUpdateAmino,
}: {
  mode: InputMode;
  input: NutritionInput;
  onUpdateInput: <K extends keyof NutritionInput>(key: K, value: NutritionInput[K]) => void;
  onUpdateNutrient: (key: NutrientKey, value: string) => void;
  onUpdateAmino: (key: AminoAcidKey, value: string) => void;
}) {
  return (
    <div className="form-layout">
      {mode === "product" && (
        <section className="card form-card">
          <div className="section-card-heading"><ScanLine size={19} /><div><h2>Product information</h2><p>Optional, used for reference lookup.</p></div></div>
          <div className="fields-stack">
            <Field label="Product name" type="text" value={input.productName} placeholder="e.g. Original oat beverage" onChange={(value) => onUpdateInput("productName", value)} />
            <Field label="Barcode (optional)" type="text" inputMode="numeric" value={input.barcode} placeholder="Enter barcode digits" onChange={(value) => onUpdateInput("barcode", value)} />
          </div>
        </section>
      )}
      <section className="card form-card">
        <div className="section-card-heading"><FlaskConical size={19} /><div><h2>Nutrition values</h2><p>Enter values from one serving on the label.</p></div></div>
        <div className="form-grid serving-grid">
          <Field label="Serving size" type="number" min="0.01" step="any" inputMode="decimal" value={input.servingSize || ""} unit={input.servingUnit} onChange={(value) => {
            const parsed = numericValue(value);
            if (parsed && parsed > 0) onUpdateInput("servingSize", parsed);
            else if (value === "") onUpdateInput("servingSize", 0);
          }} />
          <label className="field">
            <span className="field-label">Basis</span>
            <select value={input.servingUnit} onChange={(event) => onUpdateInput("servingUnit", event.target.value as ServingUnit)}>
              <option value="g">Grams (g)</option>
              <option value="ml">Milliliters (ml)</option>
            </select>
          </label>
        </div>
        <div className="form-grid">
          {fieldDefs.map(({ key, label, unit }) => (
            <Field
              key={key}
              label={label}
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={input.nutrients[key] ?? ""}
              unit={unit}
              placeholder="—"
              onChange={(value) => onUpdateNutrient(key, value)}
            />
          ))}
        </div>
      </section>
      <details className="card optional-panel">
        <summary><span><Plus size={17} /> Protein quality data <small>Optional · amino acids per g protein</small></span><ChevronRight size={17} /></summary>
        <p className="optional-help">Enter amounts in mg per g of protein to estimate the amino acid score.</p>
        <div className="form-grid">
          {aminoAcidFields.map(({ key, label }) => (
            <Field key={key} label={label} type="number" min="0" step="any" inputMode="decimal" unit="mg/g" value={input.aminoAcids[key] ?? ""} placeholder="—" onChange={(value) => onUpdateAmino(key, value)} />
          ))}
        </div>
      </details>
    </div>
  );
}

function CaptureScreen({
  busy,
  message,
  fileInput,
  onFile,
  onManual,
}: {
  busy: boolean;
  message: string;
  fileInput: MutableRefObject<HTMLInputElement | null>;
  onFile: (file: Blob | undefined) => void;
  onManual: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState("");

  useEffect(() => {
    if (!videoRef.current || !stream) return;
    videoRef.current.srcObject = stream;
    void videoRef.current.play().catch(() => {
      setCameraError("Camera preview could not start. Choose a photo or enter values manually.");
    });
    return () => stream.getTracks().forEach((track) => track.stop());
  }, [stream]);

  async function openCamera() {
    setCameraError("");
    if (!window.isSecureContext) {
      setCameraError("Camera access requires HTTPS or localhost. Choose a photo or enter values manually.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser does not support camera access. Choose a photo or enter values manually.");
      return;
    }
    try {
      setStream(await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      }));
    } catch (error) {
      const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "PermissionDeniedError");
      setCameraError(denied
        ? "Camera permission was denied. Allow camera access in browser settings, or choose a photo or enter values manually."
        : "Camera could not be opened. Choose a photo or enter values manually.");
    }
  }

  function captureFrame() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError("Camera is not ready yet. Wait a moment and try again.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("Could not capture the camera image. Choose a photo or enter values manually.");
      return;
    }
    context.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError("Could not capture the camera image. Try again or choose a photo.");
        return;
      }
      setStream(null);
      onFile(blob);
    }, "image/jpeg", .92);
  }

  return (
    <section className="card capture-card">
      <div className={`capture-visual ${stream ? "camera-active" : ""}`}>
        {stream && <video ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview" />}
        <div className="capture-corner top-left" /><div className="capture-corner top-right" />
        <div className="capture-corner bottom-left" /><div className="capture-corner bottom-right" />
        {!stream && <>
          <span className="capture-label-icon"><ScanLine size={38} /></span>
          <strong>Frame the nutrition facts</strong>
          <p>Keep the full table in view and use even lighting.</p>
        </>}
      </div>
      <div className="capture-instructions">
        <p><strong>On-device OCR</strong> extracts text on this device. Review every value before continuing.</p>
        {!window.isSecureContext && <p className="inline-alert warning">Camera capture requires HTTPS or localhost. You can select a photo or enter values manually.</p>}
        {message && <p className="inline-alert warning">{message}</p>}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        aria-label="Take or choose a nutrition label photo"
        onChange={(event) => onFile(event.target.files?.[0])}
      />
      {cameraError && <p className="inline-alert warning" role="alert">{cameraError}</p>}
      {stream ? (
        <button className="button button-primary capture-action" disabled={busy} onClick={captureFrame}><Camera size={20} /> Capture label</button>
      ) : (
        <div className="capture-buttons">
          <button className="button button-primary capture-action" disabled={busy} onClick={() => void openCamera()}><Camera size={19} /> Open camera</button>
          <button className="button button-secondary capture-action" disabled={busy} onClick={() => fileInput.current?.click()}><ScanLine size={18} /> Choose a photo</button>
        </div>
      )}
      {busy && <div className="ocr-progress" role="status"><span className="spinner" /> Loading PaddleOCR and reading locally…</div>}
      <button className="button button-quiet" onClick={onManual}>Enter values manually instead</button>
      <div className="capture-safety"><ShieldCheck size={16} /> Your image is never uploaded.</div>
    </section>
  );
}

function ReviewScreen({
  input,
  mode,
  message,
  text,
  onUpdateNutrient,
  onUpdateInput,
  onUpdateAmino,
}: {
  input: NutritionInput;
  mode: InputMode;
  message: string;
  text: string;
  onUpdateNutrient: (key: NutrientKey, value: string) => void;
  onUpdateInput: <K extends keyof NutritionInput>(key: K, value: NutritionInput[K]) => void;
  onUpdateAmino: (key: AminoAcidKey, value: string) => void;
}) {
  const found = Object.values(input.nutrients).filter((value) => value !== null).length;
  return (
    <div className="form-layout">
      <section className="review-intro card">
        <div className="review-thumbnail"><ScanLine size={28} /></div>
        <div>
          <p>Please review and correct the values before continuing.</p>
          <div className="review-badges"><span className="badge badge-green">{found} found</span><span className="badge badge-yellow">{fieldDefs.length - found} not detected</span></div>
        </div>
      </section>
      {message && <div className={`inline-alert ${found ? "success" : "warning"}`} role="status">{message}</div>}
      {text && <details className="card extracted-text"><summary>View text detected by OCR <ChevronRight size={16} /></summary><pre>{text}</pre></details>}
      {mode === "product" && (
        <section className="card form-card">
          <div className="section-card-heading"><ScanLine size={19} /><div><h2>Product information</h2><p>Optional, used for online reference lookup.</p></div></div>
          <div className="fields-stack">
            <Field label="Product name" type="text" value={input.productName} placeholder="e.g. Original oat beverage" onChange={(value) => onUpdateInput("productName", value)} />
            <Field label="Barcode (optional)" type="text" inputMode="numeric" value={input.barcode} placeholder="Enter barcode digits" onChange={(value) => onUpdateInput("barcode", value)} />
          </div>
        </section>
      )}
      <section className="card form-card">
        <div className="section-card-heading"><FlaskConical size={19} /><div><h2>Nutrition values</h2><p>OCR suggestions are editable; blank fields need manual review.</p></div></div>
        <div className="form-grid serving-grid">
          <Field label="Serving size" type="number" min="0.01" step="any" inputMode="decimal" value={input.servingSize || ""} unit={input.servingUnit} badge={input.servingSize ? "Review" : undefined} onChange={(value) => {
            const parsed = numericValue(value);
            if (parsed !== null && parsed > 0) onUpdateInput("servingSize", parsed);
            else if (value === "") onUpdateInput("servingSize", 0);
          }} />
          <label className="field"><span className="field-label">Basis</span><select value={input.servingUnit} onChange={(event) => onUpdateInput("servingUnit", event.target.value as ServingUnit)}><option value="g">Grams (g)</option><option value="ml">Milliliters (ml)</option></select></label>
        </div>
        <div className="form-grid">
          {fieldDefs.map(({ key, label, unit }) => (
            <Field key={key} label={label} type="number" min="0" step="any" inputMode="decimal" value={input.nutrients[key] ?? ""} unit={unit} placeholder="Not detected" badge={input.nutrients[key] !== null ? "OCR" : undefined} onChange={(value) => onUpdateNutrient(key, value)} />
          ))}
        </div>
      </section>
      <details className="card optional-panel">
        <summary><span><Plus size={17} /> Protein quality data <small>Optional</small></span><ChevronRight size={17} /></summary>
        <p className="optional-help">Amino acids in mg per g protein.</p>
        <div className="form-grid">{aminoAcidFields.map(({ key, label }) => <Field key={key} label={label} type="number" min="0" step="any" inputMode="decimal" unit="mg/g" value={input.aminoAcids[key] ?? ""} placeholder="—" onChange={(value) => onUpdateAmino(key, value)} />)}</div>
      </details>
    </div>
  );
}

function ScopeScreen({ selected, onChange }: { selected: string[]; onChange: (selected: string[]) => void }) {
  const groups = Array.from(new Set(scopeCatalog.map((scope) => scope.group)));
  function toggleAll(value: boolean) {
    onChange(value ? scopeCatalog.map(({ id }) => id) : []);
  }
  return (
    <div className="scope-layout">
      <div className="scope-toolbar">
        <p>Results only show checked scopes.</p>
        <div><button className="small-button" onClick={() => toggleAll(true)}>Select all</button><button className="small-button quiet-small" onClick={() => toggleAll(false)}>Clear all</button></div>
      </div>
      {groups.map((group) => (
        <section className="scope-group" key={group}>
          <h2>{group}</h2>
          <div className="card scope-list">
            {scopeCatalog.filter((scope) => scope.group === group).map(({ id, title, description }) => {
              const checked = selected.includes(id);
              return (
                <label className={`scope-option ${checked ? "checked" : ""}`} key={id}>
                  <input type="checkbox" checked={checked} onChange={() => onChange(checked ? selected.filter((scope) => scope !== id) : [...selected, id])} />
                  <span className="custom-checkbox">{checked && <Check size={14} />}</span>
                  <span className="scope-option-copy"><strong>{title}</strong><small>{description}</small></span>
                </label>
              );
            })}
          </div>
        </section>
      ))}
      {!selected.length && <p className="inline-alert warning">Choose at least one calculation scope to continue.</p>}
    </div>
  );
}

function VerifyScreen({
  input,
  online,
  busy,
  matches,
  matchedProduct,
  message,
  error,
  limitStatus,
  limitError,
  onSelect,
  onVerify,
}: {
  input: NutritionInput;
  online: boolean;
  busy: boolean;
  matches: OpenFoodFactsProduct[];
  matchedProduct: OpenFoodFactsProduct | null;
  message: string;
  error: string;
  limitStatus: VerificationLimitStatus;
  limitError: string;
  onSelect: (product: OpenFoodFactsProduct | null) => void;
  onVerify: () => void;
}) {
  const comparison = matchedProduct
    ? compareNutrients(input.nutrients, nutrientsFromOpenFoodFacts(matchedProduct), input.servingSize)
    : [];
  return (
    <div className="verify-layout">
      <section className="card lookup-card">
        <div className="section-card-heading"><ShieldCheck size={19} /><div><h2>Find a product reference</h2><p>Compare label values with Open Food Facts.</p></div></div>
        <div className="lookup-fields">
          <Field label="Product name" type="text" value={input.productName} placeholder="Product name" onChange={() => undefined} readOnly />
          <Field label="Barcode (optional)" type="text" value={input.barcode} placeholder="Barcode" onChange={() => undefined} readOnly />
        </div>
        <p className="muted lookup-note">Edit product details on the previous step.</p>
        {!online && <div className="inline-alert warning"><WifiOff size={16} /> Verification needs internet. It will work again when connectivity returns.</div>}
        {error && <div className="inline-alert warning" role="alert">{error}</div>}
        {message && <div className="inline-alert success" role="status">{message}</div>}
        {limitError
          ? <div className="inline-alert warning" role="alert">{limitError}</div>
          : limitStatus.remaining === 0
            ? <div className="inline-alert warning" role="status">
              Verification limit reached. Try again in {Math.max(1, Math.ceil(limitStatus.retryAfterMs / 1000))} seconds.
            </div>
            : <p className="muted lookup-note">
              {limitStatus.remaining} of {VERIFICATION_LIMIT} verification requests remain in this 60-second window for this browser.
            </p>}
        <button
          className="button button-soft lookup-button"
          disabled={!online || busy || Boolean(limitError) || limitStatus.remaining === 0}
          onClick={onVerify}
        >
          {busy ? <><span className="spinner dark-spinner" /> Searching…</> : <><ShieldCheck size={17} /> Verify against Open Food Facts</>}
        </button>
      </section>

      {matches.length > 1 && (
        <section className="card match-card">
          <h2>Choose the closest match</h2>
          <div className="match-list">
            {matches.map((product, index) => (
              <button className={`match-option ${matchedProduct === product ? "chosen" : ""}`} key={`${product.code}-${index}`} onClick={() => onSelect(product)}>
                <span><strong>{product.product_name}</strong><small>{product.brands || "Brand not listed"} · {product.code}</small></span>
                {matchedProduct === product && <Check size={17} />}
              </button>
            ))}
          </div>
        </section>
      )}
      {matchedProduct && (
        <section className="card comparison-card">
          <div className="comparison-title"><div><h2>Reference comparison</h2><p>{matchedProduct.product_name}{matchedProduct.brands ? ` · ${matchedProduct.brands}` : ""}</p></div><span className="badge badge-yellow">Per 100 {input.servingUnit}</span></div>
          {comparison.length ? (
            <div className="comparison-scroll">
              <table>
                <thead><tr><th>Nutrient</th><th>Your input</th><th>Database</th><th>Diff.</th></tr></thead>
                <tbody>{comparison.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{formatNutrient(row.entered, row.unit)}</td>
                    <td>{formatNutrient(row.database, row.unit)}</td>
                    <td className={Math.abs(row.difference) > 1 ? "diff-caution" : "diff-good"}>{row.difference > 0 ? "+" : ""}{row.difference.toFixed(1)} {row.unit}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="empty-comparison">No shared nutrition values are available for comparison.</p>}
          <p className="comparison-disclaimer">Reference comparison only. Formulation, serving size, and regional database differences are expected.</p>
        </section>
      )}
      <div className="reference-note"><CircleHelp size={17} /><span>This is a reference, not a pass/fail judgment. Database values may be incomplete.</span></div>
    </div>
  );
}

function formatNutrient(value: number, unit: string): string {
  return `${value.toFixed(unit === "mg" ? 0 : 1)} ${unit}`;
}

function ResultsScreen({
  results,
  input,
  mode,
  matchedProduct,
  onEdit,
  onNew,
}: {
  results: ReturnType<typeof calculateScopes>;
  input: NutritionInput;
  mode: InputMode;
  matchedProduct: OpenFoodFactsProduct | null;
  onEdit: () => void;
  onNew: () => void;
}) {
  return (
    <div className="results-layout">
      <section className="results-overview">
        <div className="results-overview-icon"><BarChart3 size={22} /></div>
        <div>
          <span className="eyebrow">COMPOSITION SNAPSHOT</span>
          <h2>{input.productName || (mode === "product" ? "Product composition" : "Nutrition values")}</h2>
          <p>Per {input.servingSize} {input.servingUnit} serving · {results.length} calculation{results.length === 1 ? "" : "s"}</p>
        </div>
        <span className="overview-decoration"><Leaf size={52} /></span>
      </section>
      {matchedProduct && <div className="reference-chip"><ShieldCheck size={15} /> Compared with {matchedProduct.product_name} · Open Food Facts</div>}
      {results.length ? (
        <div className="results-grid">{results.map((result) => <ResultCard key={result.id} result={result} />)}</div>
      ) : (
        <div className="card no-results"><h2>No scopes selected</h2><p>Go back and select at least one calculation.</p></div>
      )}
      <div className="result-secondary-actions">
        <button className="button button-secondary" onClick={onEdit}><ArrowLeft size={16} /> Edit inputs</button>
        <button className="button button-secondary" onClick={onNew}><Plus size={16} /> New calculation</button>
      </div>
    </div>
  );
}

export default App;
