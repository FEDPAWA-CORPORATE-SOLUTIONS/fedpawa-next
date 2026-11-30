"use client";

/**
 * FEDPAWA — Formulaire Générique Malléable (v4)
 * Corrigé : IDs uniques par étape, attributs name sur tous les champs,
 * logique RCCM/NIU conditionnelle, stepper avec espace, étapes masquées
 * quand inactives.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { type Locale, getPageDictionary } from "@/lib/i18n";
import { apiAuthPost, apiAuthPostForm, fetchMe } from "@/lib/auth";
import { isEmailNonVerifieError } from "@/lib/verification";
import { useEmailVerification } from "@/components/verification/EmailVerificationProvider";
import { routesFor } from "@/lib/routes";

// ---------------------------------------------------------------------------
// Types de spécification
// ---------------------------------------------------------------------------

type FieldType = "text" | "number" | "email" | "tel" | "textarea" | "select" | "date" | "checkbox";

type FieldSpec = {
  name: string;
  label: string;
  type: FieldType;
  placeholder?: string;
  required?: boolean;
  pattern?: string;
  options?: string[];
  errorRequired?: string;
  errorPattern?: string;
  rows?: number;
  default?: string;
  accept?: string;
  dependsOn?: { field: string; value: string };
  requiredIf?: { field: string; value: string };
  hint?: string;
};

type FileDropzoneSpec = {
  id: string;
  title: string;
  hint: string;
  accept: string;
  required?: boolean;
};

type CheckboxSpec = {
  name: string;
  label: string;
  required?: boolean;
  errorRequired?: string;
  hint?: string;
};

type RadioSpec = {
  id: string;
  label: string;
  desc?: string;
  hint?: string;
};

type OptionSpec = {
  id: string;
  label: string;
  desc?: string;
};

type PackSpec = {
  id: string;
  label: string;
  priceFCFA: number;
  badge?: string;
  usd?: number;
  features?: Record<string, string[]>;
};

type GammeSpec = {
  id: string;
  label: string;
  badge?: string;
  title?: string;
  desc?: string;
  packs?: PackSpec[];
};

type PeriodiciteSpec = {
  id: string;
  label: string;
  months: number;
};

type InvoiceDetailSpec = {
  label: string;
  serviceLine: string;
  amountFCFA: number;
  companyName?: string;
  companyNiu?: string;
  companyRccm?: string;
  companyAddress?: string;
  companyPhone?: string;
  companyEmail?: string;
  invoiceLabel?: string;
  invoiceNumLabel?: string;
  invoiceDateLabel?: string;
  billedToLabel?: string;
  serviceLabel?: string;
  periodLabel?: string;
  designationLabel?: string;
  amountLabel?: string;
  totalLabel?: string;
  footer?: string;
  footerEnd?: string;
};

type KycCheckSpec = {
  title: string;
  text: string;
  alreadyText: string;
  alreadyEnd: string;
};

type PayButtonSpec = { label: string };

type FormSpec = {
  serviceId: string;
  serviceName: string;
  endpoint: string;
  priceFixedFCFA?: number;
  priceLabel?: string;
  contract?: boolean;
  hideStepper?: boolean;
  totalSteps: number;
  formTitle: string;
  formSubtitle?: string;
  steps: StepSpec[];
  gammes?: GammeSpec[];
  packs?: PackSpec[];
  packDetails?: Record<string, PackSpec>;
  periodicites?: PeriodiciteSpec[];
  invoice?: InvoiceDetailSpec;
  invoiceDetail?: InvoiceDetailSpec;
  payButton?: PayButtonSpec;
  checkboxes?: CheckboxSpec[];
  localStorageKey: string;
  successMessage: string;
  successLink: string;
  autoFillFromMe?: string[];
  devisMessage?: string;
  kycCheck?: KycCheckSpec;
  statutStructure?: boolean;
  formeAutre?: boolean;
  rccmNiuConditional?: boolean;
  noImmat?: boolean;
  smartDetection?: boolean;
  thirdDropzone?: boolean;
  kycAlready?: boolean;
  urlPackParam?: boolean;
  lockScroll?: boolean;
  successWithClient?: boolean;
};

type StepSpec = {
  id: number;
  title: string;
  description?: string;
  fields?: FieldSpec[];
  files?: FileDropzoneSpec[];
  radios?: RadioSpec[];
  options?: OptionSpec[];
  checkboxes?: CheckboxSpec[];
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function emptyState(spec: FormSpec): Record<string, any> {
  const state: Record<string, any> = { options: [], files: {} };
  spec.steps.forEach((step) => {
    step.fields?.forEach((f) => {
      state[f.name] = f.default ?? "";
    });
    step.checkboxes?.forEach((cb) => {
      state[cb.name] = false;
    });
    step.radios?.forEach((r) => {
      // Pas de pré-sélection : l'utilisateur doit choisir activement
      if (state["_radio_" + step.id] === undefined) state["_radio_" + step.id] = "";
    });
  });
  state.chkCgv = false;
  state.chkCadre = false;
  state.chkExactitude = false;
  state.noImmat = false;
  state.gamme = "";
  state.pack = "";
  state.periodicite = "";
  state.statutStructure = "existante";
  state.formeAutre = "";
  state.rccm = "";
  state.niu = "";
  state.kycDone = false;
  return state;
}

function fmtFCFA(n: number): string {
  return n.toLocaleString("fr-FR") + " FCFA";
}

function meKeyFor(fieldName: string): string {
  const map: Record<string, string> = {
    nomComplet: "fullName",
    civilite: "civilite",
    nationalite: "nationality",
    email: "email",
    telephone: "phone",
    adresse: "address",
    ville: "city",
    rccm: "rccm",
    niu: "niu",
  };
  return map[fieldName] ?? fieldName;
}

function isFieldVisible(field: FieldSpec, form: Record<string, any>): boolean {
  if (!field.dependsOn) return true;
  return form[field.dependsOn.field] === field.dependsOn.value;
}

function isFieldRequired(field: FieldSpec, form: Record<string, any>): boolean {
  if (field.requiredIf) {
    return form[field.requiredIf.field] === field.requiredIf.value;
  }
  return field.required ?? false;
}

/**
 * Détermine si un brouillon contient des saisies utilisateur réelles.
 * Ignore les métadonnées (step, savedAt, statutStructure) et les collections
 * vides (options, files). Retourne false si le brouillon est vide ou invalide.
 */
function isDraftMeaningful(draft: Record<string, any>, spec: FormSpec): boolean {
  const empty = emptyState(spec);
  const ignoredKeys = ["step", "savedAt", "options", "files"];
  const keys = Object.keys(draft);
  if (keys.length === 0) return false;
  let meaningful = false;
  for (const k of keys) {
    if (ignoredKeys.includes(k)) continue;
    const ev = empty[k];
    const v = draft[k];
    if (ev === undefined) continue;
    if (Array.isArray(ev)) {
      if (JSON.stringify(ev) !== JSON.stringify(v)) meaningful = true;
    } else if (typeof ev === "object" && ev !== null) {
      if (JSON.stringify(ev) !== JSON.stringify(v)) meaningful = true;
    } else if (ev !== v) {
      meaningful = true;
    }
  }
  return meaningful;
}

// ============================================================================
// Composant DropzoneGen — extrait hors de GeneriqueFormulaire
// Modèle identique à l'ancien formulaire (SouscriptionNouveauFlux.tsx) :
// état local, attribut HTML "hidden" sur l'input, aucun style CSS bloquant.
// Cela évite que le composant ne soit recréé à chaque render du parent.
// ============================================================================
interface DropzoneGenProps {
  field: FileDropzoneSpec;
  file: File | null | undefined;
  onFileChange: (file: File) => void;
  dragOver: string | null;
  onDragOver: (id: string) => void;
  onDragLeave: () => void;
  onDrop: (files: FileList) => void;
}

function DropzoneGen({
  field,
  file,
  onFileChange,
  dragOver,
  onDragOver,
  onDragLeave,
  onDrop,
}: DropzoneGenProps) {
  const fieldId = "step-dz-" + field.id;
  return (
    <div
      className={
        "dropzone" +
        (field.required ? " required" : "") +
        (file ? " has-file" : "") +
        (dragOver === field.id ? " drag-over" : "")
      }
      id={"step-dz-" + field.id}
      onClick={() => document.getElementById(fieldId + "-input")?.click()}
      onDragOver={(e) => { e.preventDefault(); onDragOver(field.id); }}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        e.preventDefault();
        onDragLeave();
        if (e.dataTransfer.files.length)
          onDrop(e.dataTransfer.files);
      }}
      style={{ cursor: "pointer" }}
    >
      <svg className="dropzone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
      <h5>{field.title} {field.required && <em className="req">*</em>}</h5>
      <p>{field.hint}</p>
      <span className="dz-filename">{file ? `📄 ${file.name} (${Math.round(file.size / 1024)} Ko)` : ""}</span>
      <input
        id={fieldId + "-input"}
        type="file"
        name={field.id}
        hidden
        accept={field.accept}
        onChange={(e) => {
          if (e.target.files?.length)
            onFileChange(e.target.files[0]);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Composant principal
// ---------------------------------------------------------------------------

interface GeneriqueFormulaireProps {
  locale?: Locale;
  spec: FormSpec;
}

export default function GeneriqueFormulaire({ locale = "fr", spec }: GeneriqueFormulaireProps) {
  /**
   * ============================================================================
   * DRAFT RECOVERY — voir DRAFT_RECOVERY.md dans ce même dossier pour la
   * documentation complète du fonctionnement (sauvegarde localStorage, chargement,
   * modal de reprise, boutons Reprendre/Recommencer, corrections de bugs).
   * ============================================================================
   */
  const t = getPageDictionary(locale, "generiqueFormulaire");
  const routes = routesFor(locale);
  const verif = useEmailVerification();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Record<string, any>>(emptyState(spec));
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [showSuccess, setShowSuccess] = useState(false);
  const [smartModal, setSmartModal] = useState<"closed" | "open" | "blocked">("closed");
  const [savedDraft, setSavedDraft] = useState<any | null>(null);
  const [draftResolved, setDraftResolved] = useState(false);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [kycDoneServer, setKycDoneServer] = useState<string | null>(null);
  const meRef = useRef<Record<string, string | undefined> | null>(null);
  const hasPendingDraft = useRef(false);
  // Mis à true par resumeDraft/restartDraft pour sauter la sauvegarde immédiate
  // qui sinon ré-écrirait le brouillon dans localStorage juste après sa suppression.
  const skipNextSave = useRef(false);
  const [invoice, setInvoice] = useState<{ dateStr: string; num: string } | null>(null);
  const [isCreationStructure, setIsCreationStructure] = useState(spec.statutStructure ? false : true);
  const [debugDialogOpen, setDebugDialogOpen] = useState(false);
  const [debugDialog, setDebugDialog] = useState<{ title: string; message: string }[]>([]);

  const TOTAL_STEPS = spec.totalSteps;
  const DRAFT_KEY = spec.localStorageKey;
  const stepLabels = spec.steps.map((s) => s.title);

  const hasUserEdited = useRef(false);
  // Réponses brutes du backend /api/v1/souscription/upload, alimentées par
  // uploadAllFiles et affichées dans le dialog APRÈS le retour de la requête.
  const uploadRawResponses = useRef<Record<string, any>>({});
  const set = (key: string, value: any) => {
    hasUserEdited.current = true;
    setForm((f) => ({ ...f, [key]: value }));
  };

  // ---------- Facture : numéro et date ----------
  useEffect(() => {
    if (!spec.invoiceDetail) return;
    const now = new Date();
    setInvoice({
      dateStr: now.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }),
      num: "F-" + now.getFullYear() + "-" + String(now.getTime()).slice(-6),
    });
  }, [spec.invoiceDetail]);

  // ---------- Pré-remplissage depuis /me (incluant RCCM/NIU) ----------
  useEffect(() => {
    (async () => {
      try {
        const me = await fetchMe();
        if (me && (me as any).authenticated) {
          meRef.current = me as unknown as Record<string, string | undefined>;
          // Auto-remplissage direct via setForm : ne PAS utiliser set() ici,
          // sinon hasUserEdited.current passerait à true et le save effect
          // créerait un brouillon "fantôme" sans aucune saisie utilisateur.
          setForm((prev) => {
            const next: Record<string, any> = { ...prev };
            spec.autoFillFromMe?.forEach((key) => {
              const src = meRef.current![meKeyFor(key)];
              if (!src) return;
              if (!next[key]) next[key] = src;
            });
            return next;
          });
          if (me.kyc_status) setKycDoneServer(me.kyc_status);
        }
      } catch {
        /* dégradation silencieuse */
      }
    })();
  }, []);

  // ---------- Paramètre URL ?pack= ----------
  useEffect(() => {
    if (!spec.urlPackParam) return;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const urlPack = searchParams.get("pack");
      if (urlPack && spec.packDetails && spec.packDetails[urlPack]) {
        const gamme = urlPack.startsWith("national-") ? "nationale" : "internationale";
        set("gamme", gamme);
        set("pack", urlPack);
      }
    } catch {
      /* ignoré */
    }
  }, [spec.urlPackParam]);

  // ---------- Chargement brouillon ----------

  useEffect(() => {
    console.log("[DRAFT] useEffect chargement : DRAFT_KEY =", DRAFT_KEY);
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      console.log("[DRAFT] raw depuis localStorage :", raw ? raw.substring(0, 200) + "..." : "null");
      if (!raw) return;
      let d: any;
      try {
        d = JSON.parse(raw);
      } catch {
        // JSON invalide : supprimer la clé et ne pas afficher la modale
        console.log("[DRAFT] JSON invalide, suppression de la clé");
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignoré */ }
        return;
      }
      if (!isDraftMeaningful(d, spec)) {
        // Brouillon vide ou sans données utilisateur : nettoyer localStorage
        console.log("[DRAFT] Brouillon vide, suppression de la clé");
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignoré */ }
        return;
      }
      setSavedDraft(d);
      hasPendingDraft.current = true;
      console.log("[DRAFT] setSavedDraft appelé avec :", d, "et form NON restauré (attente clic Reprendre)");
    } catch {
      /* ignoré */
    }
  }, [DRAFT_KEY]);

  useEffect(() => {
    console.log("[DRAFT] useEffect sauvegarde : form =", form, "step =", step);
    // Ne pas écraser un brouillon en attente de reprise (utilisateur n'a pas encore tranché)
    if (hasPendingDraft.current) return;
    // Sauter la sauvegarde immédiate après Reprendre/Recommencer : le brouillon
    // vient d'être consommé/purgé, setForm/setStep ne doivent pas le re-sauvegarder.
    if (skipNextSave.current) {
      skipNextSave.current = false;
      console.log("[DRAFT] Sauvegarde sautée : reprise/recommencement vient de résoudre le brouillon");
      return;
    }
    // Ne sauvegarder que si l'utilisateur a réellement édité un champ.
    // Évite les brouillons fantômes créés par l'auto-remplissage /me seul.
    if (!hasUserEdited.current) {
      console.log("[DRAFT] Sauvegarde ignorée : aucune édition utilisateur (hasUserEdited = false)");
      return;
    }
    // Ne pas sauvegarder si le formulaire ne contient pas de saisies utilisateur réelles
    if (!isDraftMeaningful(form, spec)) {
      console.log("[DRAFT] Sauvegarde ignorée : formulaire vide, localStorage non modifié");
      return;
    }
    try {
      const draft: any = { ...form, step, savedAt: new Date().toISOString() };
      delete draft.files;
      delete draft.options;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      console.log("[DRAFT] sauvegardé dans localStorage :", draft);
    } catch {
      /* quota / navigation privée */
    }
  }, [form, step, DRAFT_KEY]);

  // ---------- Verrou du scroll pendant modale de reprise ----------

  useEffect(() => {
    console.log("[DRAFT] useEffect scroll lock : savedDraft =", !!savedDraft, "draftResolved =", draftResolved);
    if (!spec.lockScroll) return;
    const shouldLock = !!savedDraft && !draftResolved;
    // Ne toucher à overflow que quand on verrouille ; ne jamais écrire "" à la place
    // de la valeur d'origine quand on ne verrouille pas.
    if (!shouldLock) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [savedDraft, draftResolved, spec.lockScroll]);

  // Sécurité : quand le dialog de debug s'affiche, son contenu (réponses brutes
  // backend /upload et /souscription) est aussi écrit dans la console.
  useEffect(() => {
    if (debugDialog.length > 0) {
      const last = debugDialog[debugDialog.length - 1];
      console.log("[DEBUG-DIALOG] " + last.title + "\n" + last.message);
    }
  }, [debugDialog]);

  const resumeDraft = () => {
    console.log("[DRAFT] resumeDraft appelé : savedDraft =", savedDraft);
    // Sauter la prochaine sauvegarde : setForm/setStep ci-dessous ne doivent pas
    // réécrire le brouillon (déjà conservé) juste après la reprise.
    skipNextSave.current = true;
    const d = savedDraft;
    if (d) {
      // Fusionner le brouillon avec l'état vide pour garantir des champs propres
      const merged: any = { ...emptyState(spec), ...d, options: [], files: {} };
      setForm(merged);
      const nextStep =
        typeof d.step === "number" && d.step >= 1 && d.step <= TOTAL_STEPS ? d.step : 1;
      setStep(nextStep);
    }
    setSavedDraft(null);
    setDraftResolved(true);
    hasPendingDraft.current = false;
    // CONSERVER le brouillon coûte que coûte : on ne supprime PAS DRAFT_KEY ici.
    // Il n'est purgé que sur soumission réussie (res.ok) ou via "Recommencer".
    // Ainsi, si l'utilisateur recharge sans avoir modifié, le brouillon est toujours là.
    console.log("[DRAFT] resumeDraft terminé : savedDraft mis à null, draftResolved = true, brouillon CONSERVÉ dans localStorage");
  };

  const restartDraft = () => {
    console.log("[DRAFT] restartDraft appelé");
    // Sauter la prochaine sauvegarde : setForm/setStep ci-dessous ne doivent pas
    // re-sauvegarder un état juste après la purge de localStorage.
    skipNextSave.current = true;
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignoré */ }
    setSavedDraft(null);
    setDraftResolved(true);
    hasPendingDraft.current = false;

    // Réinitialiser proprement : appliquer autoFillFromMe directement dans setForm
    // pour éviter de lire un form périmé dans une boucle avec set().
    const fresh: any = { ...emptyState(spec), options: [], files: {} };
    if (meRef.current) {
      spec.autoFillFromMe?.forEach((key) => {
        const src = meRef.current![meKeyFor(key)];
        if (!src) return;
        if (!fresh[key]) fresh[key] = src;
      });
    }
    setForm(fresh);
    setStep(1);
    hasUserEdited.current = false;
    console.log("[DRAFT] restartDraft terminé");
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // ---------- Prix avec pack détaillé ----------
  const months = useMemo(() => {
    const p = form.periodicite;
    if (p === "mensuel") return 1;
    if (p === "semestriel") return 6;
    if (p === "annuel") return 12;
    return 1;
  }, [form.periodicite]);

  const currentPack = useMemo(() => {
    if (!spec.packDetails || !form.pack) return null;
    return spec.packDetails[form.pack] ?? null;
  }, [spec.packDetails, form.pack]);

  const basePrice = useMemo(() => {
    if (currentPack) return currentPack.priceFCFA;
    return spec.priceFixedFCFA ?? 0;
  }, [currentPack, spec]);

  const totalPrice = useMemo(() => basePrice * months, [basePrice, months]);

  // ---------- Validation ----------
  function validateStep(n: number): string[] {
    const errs: string[] = [];
    const fieldErrs: Record<string, string[]> = {};
    const f = form;
    const stepDef = spec.steps.find((s) => s.id === n);
    if (!stepDef) return [];

    stepDef.fields?.forEach((field) => {
      if (!isFieldVisible(field, f)) return;
      const v = f[field.name];
      if (isRCCNiuConditional(field, f) && f.statutStructure !== "creation") {
        // RCCM/NIU requis seulement si pas en création
        if ((field.name === "rccm" || field.name === "niu") && !v) {
          errs.push(field.errorRequired || "Champ requis");
          if (!fieldErrs[field.name]) fieldErrs[field.name] = [];
          fieldErrs[field.name].push(field.errorRequired || "Champ requis");
        }
      } else {
        if (isFieldRequired(field, f) && (v == null || String(v).trim() === "")) {
          errs.push(field.errorRequired || "Champ requis");
          if (!fieldErrs[field.name]) fieldErrs[field.name] = [];
          fieldErrs[field.name].push(field.errorRequired || "Champ requis");
        }
      }
      if (field.pattern && v && !new RegExp(field.pattern).test(String(v))) {
        errs.push(field.errorPattern || "Format invalide");
        if (!fieldErrs[field.name]) fieldErrs[field.name] = [];
        fieldErrs[field.name].push(field.errorPattern || "Format invalide");
      }
    });

    stepDef.files?.forEach((file) => {
      if (file.required && !(f.files?.[file.id] instanceof File)) {
        errs.push(`Le fichier ${file.title} est requis`);
      }
    });

    // Radios requises (ex: sélection du type de contrat, statut de la structure)
    if (stepDef.radios && stepDef.radios.length > 0) {
      const radioKey = "_radio_" + stepDef.id;
      if (!f[radioKey]) {
        errs.push("Veuillez sélectionner une option");
      }
    }

    // Gamme et pack sont déjà validés comme fields normaux
    // dans la boucle stepDef.fields ci-dessus quand ils sont présents à l'étape actuelle.
    // Aucune vérification globale ici : elle causerait des erreurs à tort
    // sur des étapes qui ne demandent pas la gamme ou le pack.

    setFieldErrors(fieldErrs);
    return [...new Set(errs)];
  }

  function isRCCNiuConditional(field: FieldSpec, form: Record<string, any>): boolean {
    return (field.name === "rccm" || field.name === "niu") && !!spec.rccmNiuConditional;
  }

  function validateFinal(): string[] {
    const allErrs: string[] = [];
    spec.steps.forEach((s) => {
      allErrs.push(...validateStep(s.id));
    });
    if (spec.checkboxes) {
      spec.checkboxes.forEach((cb) => {
        if (cb.required && !form[cb.name]) {
          allErrs.push(cb.errorRequired || "Champ requis");
        }
      });
    } else if (!spec.invoiceDetail) {
      ["chkCgv", "chkCadre", "chkExactitude"].forEach((k) => {
        if (!form[k]) allErrs.push(`Veuillez cocher ${k}`);
      });
    }
    return [...new Set(allErrs)];
  }

  function domNext() {
    const errs = validateStep(step);
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    if (step < TOTAL_STEPS) setStep(step + 1);
  }

  function domPrev() {
    if (step > 1) setStep(step - 1);
  }

  function goToStep(n: number) {
    if (n >= 1 && n <= TOTAL_STEPS) setStep(n);
  }

  // ---------- Smart-détection noImmat ----------
  const handleNoImmat = (checked: boolean) => {
    set("noImmat", checked);
    if (checked) setSmartModal("open");
    else setSmartModal("closed");
  };

  // ---------- Sélecteur gamme (cartes cliquables) ----------
  const handleGammeChange = (id: string) => {
    set("gamme", id);
    set("pack", "");
    const gamme = spec.gammes?.find((g) => g.id === id);
    if (gamme?.packs?.[0]) {
      set("pack", gamme.packs[0].id);
    }
  };

  // DropzoneGen déplacé hors du composant (définition ci-dessus)

  // ---------- Upload fichiers ----------
  const uploadAllFiles = async (): Promise<Record<string, string>> => {
    const uploaded: Record<string, string> = {};
    uploadRawResponses.current = {};
    const files = form.files || {};
    for (const [fieldId, file] of Object.entries(files)) {
      if (!(file instanceof File)) {
        if (typeof file === "string" && file) {
          uploaded[fieldId] = file;
        }
        continue;
      }
      const formData = new FormData();
      formData.append("file", file);
      try {
        const res = await apiAuthPostForm<any>("/api/v1/souscription/upload", formData);
        uploadRawResponses.current[fieldId] = res;
        if (res.ok && res.path) {
          uploaded[fieldId] = res.path;
        } else {
          const uploadResFull = JSON.stringify(res);
          throw new Error((res.message || "Échec upload fichier") + " | réponse backend (/upload) COMPLÈTE: " + uploadResFull);
        }
      } catch (err: any) {
        setErrors([err?.message || `Échec upload ${fieldId}`]);
        throw err;
      }
    }
    return uploaded;
  };

  // ---------- Submit ----------
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateFinal();
    if (errs.length) {
      console.log("[BLOCAGE 1] VALIDATION :", {
        errsLength: errs.length,
        errs: errs,
        totalSteps: TOTAL_STEPS,
        steps: spec.steps.map((s) => ({
          id: s.id,
          fields: s.fields?.map((f) => f.name),
          files: s.files?.map((f) => f.id),
          checkboxes: s.checkboxes?.map((c) => c.name),
        })),
        formFiles: form.files,
        formCheckboxes: { chkCgv: form.chkCgv, chkCadre: form.chkCadre, chkExactitude: form.chkExactitude },
      });
      const bloc1Msg = "DEBUG BLOCAGE 1 — VALIDATION :\n" +
        "errs.length: " + errs.length + "\n" +
        "errs: " + errs.join(", ") + "\n" +
        "TOTAL_STEPS: " + TOTAL_STEPS + "\n" +
        "steps: " + JSON.stringify(spec.steps.map((s) => ({
          id: s.id,
          fields: s.fields?.map((f) => f.name),
          files: s.files?.map((f) => f.id),
          checkboxes: s.checkboxes?.map((c) => c.name),
        }))) + "\n" +
        "form.files: " + JSON.stringify(form.files) + "\n" +
        "form.checkboxes: " + JSON.stringify({ chkCgv: form.chkCgv, chkCadre: form.chkCadre, chkExactitude: form.chkExactitude });
      setDebugDialogOpen(true);
      setDebugDialog(prev => [...(prev || []), { title: "BLOCAGE 1 — VALIDATION", message: bloc1Msg }]);
      setErrors(errs);
      return;
    }
    setErrors([]);

    if (form.noImmat) {
      console.log("[BLOCAGE 2] NO IMMAT :", {
        formNoImmat: form.noImmat,
        specNoImmat: spec.noImmat,
        formStatutStructure: form.statutStructure,
      });
      const bloc2Msg = "DEBUG BLOCAGE 2 — NO IMMAT :\n" +
        "form.noImmat: " + form.noImmat + "\n" +
        "spec.noImmat: " + spec.noImmat + "\n" +
        "form.statutStructure: " + form.statutStructure;
      setDebugDialogOpen(true);
      setDebugDialog(prev => [...(prev || []), { title: "BLOCAGE 2 — NO IMMAT", message: bloc2Msg }]);
      setSmartModal("open");
      return;
    }

    try {
      console.log("[BLOCAGE 4] UPLOAD FICHIERS :", {
        formFiles: form.files,
        specFilesRequis: spec.steps.flatMap((s) => s.files?.map((f) => ({ id: f.id, required: f.required }))),
      });
      const uploadMsg = "DEBUG BLOCAGE 4 — UPLOAD FICHIERS :\n" +
        "form.files: " + JSON.stringify(form.files) + "\n" +
        "spec files requis: " + JSON.stringify(spec.steps.flatMap((s) => s.files?.map((f) => ({ id: f.id, required: f.required })))) + "\n" +
        "upload en cours...";
      // PAS de dialog ici : la requête /upload est en pending. On loggue seulement
      // dans la console ; le dialog s'ouvrira quand la réponse sera revenue.
      console.log(uploadMsg);
      const hasFileUploads = Object.values(form.files || {}).some((f) => f instanceof File);
      const uploadedFiles = await uploadAllFiles();
      // Retour de /upload reçu : on affiche maintenant les réponses brutes.
      if (hasFileUploads) {
      setDebugDialogOpen(true);
        setDebugDialog(prev => [...(prev || []), {
          title: "UPLOAD — RÉPONSE BACKEND (/upload)",
          message: "DEBUG UPLOAD — réponses brutes de /api/v1/souscription/upload (retour reçu) :\n" +
            "fichiers uploadés (chemins): " + JSON.stringify(uploadedFiles) + "\n" +
            "reponses brutes: " + JSON.stringify(uploadRawResponses.current),
        }]);
      }

      const payload: any = { ...form };
      if (currentPack) payload.planLabel = currentPack.label;
      payload.prix = totalPrice;
      delete payload.files;
      delete payload.options;
      Object.assign(payload, uploadedFiles);

      // ALERTE DEBUG : afficher les données sensibles avant envoi
      const debugPayload = { ...payload };
      delete debugPayload.files;
      delete debugPayload.options;
      const envoiMsg = "DEBUG ENVOI SOUSCRIPTION :\n" +
        "prix: " + payload.prix + "\n" +
        "totalPrice: " + totalPrice + "\n" +
        "currentPack: " + (currentPack ? currentPack.label + " (" + currentPack.priceFCFA + ")" : "null") + "\n" +
        "form.pack: " + form.pack + "\n" +
        "form.periodicite: " + form.periodicite + "\n" +
        "payload complet: " + JSON.stringify(debugPayload);
      // PAS de dialog ici : la requête /souscription est en pending. Le payload part
      // en console ; le dialog s'ouvrira sur la réponse reçue (BLOCAGE 5/7).
      console.log(envoiMsg);
      // Ne rien effacer : garder tout l'historique des blocages (1, 2, 3, etc.)
      // pour qu'ils s'affichent en cumul avec le blocage final (5 ou 6).
      // L'entrée UPLOAD est remplacée naturellement si elle existe déjà.

      if (verif.unverified) {
        console.log("[BLOCAGE 3] EMAIL NON VERIFIE :", {
          verifUnverified: verif.unverified,
          verifStatus: verif.status,
          verifGateOpen: verif.gateOpen,
        });
        const bloc3Msg = "DEBUG BLOCAGE 3 — EMAIL NON VERIFIE :\n" +
          "verif.unverified: " + verif.unverified + "\n" +
          "verif.status: " + verif.status + "\n" +
          "verif.gateOpen: " + verif.gateOpen;
      setDebugDialogOpen(true);
        setDebugDialog(prev => [...(prev || []), { title: "BLOCAGE 3 — EMAIL NON VERIFIE", message: bloc3Msg }]);
        verif.requestGate();
        return;
      }
      const res = await apiAuthPost<any>(spec.endpoint, payload);
      if (res.ok || res.status === 'payment_pending') {
        localStorage.removeItem(DRAFT_KEY);
        // Stocker le draftId pour la redirection vers le flux unifié Signature → Paiement
        const draftId = res.draft_id ?? res.id ?? res.draftId ?? res.subscription_id;
        if (draftId) {
          localStorage.setItem('fedpawa_redirect_draft_id', String(draftId));
        }
        // Stocker les infos de paiement quand le statut est payment_pending
        if (res.status === 'payment_pending') {
          localStorage.setItem('fedpawa_payment_pending', JSON.stringify({
            transaction_id: res.transaction_id,
            subscription_id: res.subscription_id,
            client_id: res.client_id,
            numero_dossier: res.numero_dossier,
            otp_demo: res.otp_demo,
          }));
        }
        // Redirection vers le nouveau flux unifié (SouscriptionNouveauFlux)
        console.log("[BLOCAGE 7] REDIRECTION :", {
          resOk: res.ok,
          draftIdResolved: (res.draft_id ?? res.id ?? res.draftId) || null,
          redirectUrl: '/souscription/signature-paiement',
          localStorageDraftId: localStorage.getItem('fedpawa_redirect_draft_id') || null,
        });
        const bloc7Msg = "DEBUG BLOCAGE 7 — REDIRECTION :\n" +
          "res.ok: " + res.ok + "\n" +
          "draftId: " + ((res.draft_id ?? res.id ?? res.draftId) || 'AUCUN') + "\n" +
          "redirectUrl: /souscription/signature-paiement\n" +
          "localStorage fedpawa_redirect_draft_id: " + (localStorage.getItem('fedpawa_redirect_draft_id') || 'rien') + "\n" +
          "reponse brute (/souscription): " + JSON.stringify(res);
      setDebugDialogOpen(true);
        setDebugDialog(prev => [...(prev || []), { title: "BLOCAGE 7 — REDIRECTION", message: bloc7Msg }]);
        window.location.href = '/souscription/signature-paiement';
      } else {
        console.log("[BLOCAGE 5] REPONSE API ERREUR :", {
          specEndpoint: spec.endpoint,
          resOk: res.ok,
          resStatus: res.status,
          resMessage: res.message,
          resError: res.error,
          payloadPrix: payload.prix,
          payloadPack: payload.pack,
          payloadPeriodicite: payload.periodicite,
          payloadEmail: payload.email,
          draftIdResolved: (res.draft_id ?? res.id ?? res.draftId) || null,
          resRaw: res,
        });
        // ALERTE DEBUG : réponse d'erreur de l'API
        const bloc5Msg = "DEBUG BLOCAGE 5 — REPONSE API ERREUR :\n" +
          "spec.endpoint: " + spec.endpoint + "\n" +
          "res.ok: " + res.ok + "\n" +
          "res.status: " + (res.status || 'inconnu') + "\n" +
          "res.message: " + (res.message || 'aucun') + "\n" +
          "res.error: " + (res.error || 'aucun') + "\n" +
          "payload.prix: " + payload.prix + "\n" +
          "payload.pack: " + payload.pack + "\n" +
          "payload.periodicite: " + payload.periodicite + "\n" +
          "payload.email: " + payload.email + "\n" +
          "draftId resolu: " + ((res.draft_id ?? res.id ?? res.draftId) || 'AUCUN') + "\n" +
          "reponse brute: " + JSON.stringify(res) + "\n" +
          "reponse backend (/souscription) COMPLÈTE (sans troncature): " + JSON.stringify(res);
        setDebugDialogOpen(true);
        setDebugDialog(prev => [...(prev || []), { title: "BLOCAGE 5 — REPONSE API ERREUR", message: bloc5Msg }]);
        setErrors([res.message || "Erreur lors de la soumission"]);
      }
    } catch (err: any) {
      console.log("[BLOCAGE 6] EXCEPTION :", {
        errMessage: err?.message || 'aucun',
        errStatus: err?.status || 'aucun',
        isEmailNonVerifieError: isEmailNonVerifieError(err),
        errDetail: JSON.stringify(err),
      });
      // ALERTE DEBUG : exception réseau/API
      const bloc6Msg = "DEBUG BLOCAGE 6 — EXCEPTION :\n" +
        "err.message: " + (err?.message || 'aucun') + "\n" +
        "err.status: " + (err?.status || 'aucun') + "\n" +
        "isEmailNonVerifieError: " + isEmailNonVerifieError(err) + "\n" +
        "detail: " + JSON.stringify(err) + "\n" +
        "exception backend COMPLÈTE (sans troncature): " + JSON.stringify(err);
      setDebugDialogOpen(true);
      setDebugDialog(prev => [...(prev || []), { title: "BLOCAGE 6 — EXCEPTION", message: bloc6Msg }]);
      if (isEmailNonVerifieError(err)) {
        verif.requestGate();
        return;
      }
      setErrors(["Erreur réseau lors de la soumission"]);
    }
  };

  const gateModalOpen =
    verif.status === "unverified" ||
    (verif.gateOpen && verif.status !== "anonymous" && verif.status !== "verified");
  const resumePending = !!savedDraft && !draftResolved;
  console.log("[RENDER] showResumeModal calculé :", {
    savedDraft: !!savedDraft,
    draftResolved,
    gateModalOpen,
    smartModal,
    resumePending: !!savedDraft && !draftResolved,
    showResumeModal: (!!savedDraft && !draftResolved && smartModal === "closed"),
  });
  const showResumeModal =
    resumePending && smartModal === "closed";

  // ============================================================================
  // RENDU
  // ============================================================================

  return (
    <>
      {/* STEPPER — affiché sur tous les formulaires */}
      <div className="progress-wrapper" id="genStepper">
        <div className="container">
          <div className="gen-step-mobile" id="genStepMobile">
            <div className="gen-step-mobile-bar">
              <div
                className="gen-step-mobile-fill"
                id="genStepFill"
                style={{ width: `${((step - 1) / Math.max(TOTAL_STEPS - 1, 1)) * 100}%` }}
              />
            </div>
          </div>
          <div className="progress-container">
            <div className="progress-line">
              <div
                className="progress-line-fill"
                id="progressFill"
                style={{ width: `${((step - 1) / Math.max(TOTAL_STEPS - 1, 1)) * 100}%` }}
              />
            </div>
            {stepLabels.map((label, i) => {
              const n = i + 1;
              const isActive = n === step;
              return (
                <div
                  key={n}
                  className={
                    "progress-step" +
                    (isActive ? " active" : n < step ? " completed" : "") +
                    (isActive ? " active-step" : "")
                  }
                  data-step={n}
                  onClick={() => n < step && goToStep(n)}
                  style={{
                    cursor: n < step ? "pointer" : "default",
                  }}
                >
                  <div className="progress-dot">{n}</div>
                  {isActive && <span className="progress-label">{label}</span>}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: "32px 16px 64px" }}>
        <div className="tunnel-layout-v2">
          <div className="tunnel-card" style={{ padding: 40, boxShadow: "none", border: "1px solid var(--color-border)", maxWidth: 700, margin: "0 auto" }} id="generiqueForm">
            {showSuccess ? (
              <div id="form-success" style={{ textAlign: "center", padding: "60px 20px" }}>
                <div style={{ width: 80, height: 80, margin: "0 auto 24px", borderRadius: "50%", background: "var(--color-primary)", display: "grid", placeItems: "center" }}>
                  <svg viewBox="0 0 24 24" width={40} height={40} fill="none" stroke="#fff" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <h2 style={{ fontSize: "1.5rem", marginBottom: 12 }}>
                  {t.successTitle || "Demande enregistrée"}
                </h2>
                {spec.successWithClient && form.nomComplet ? (
                  <p style={{ color: "var(--color-text-muted)", maxWidth: 480, margin: "0 auto 8px" }}>
                    Votre dossier a bien été transmis, {form.nomComplet}. Nos équipes vous recontacteront sous 24h.
                  </p>
                ) : (
                  <p style={{ color: "var(--color-text-muted)", maxWidth: 480, margin: "0 auto 8px" }}>
                    {spec.successMessage}
                  </p>
                )}
                <Link href={routes.espaceClient} className="btn btn-primary btn-block">
                  {spec.successLink}
                </Link>
              </div>
            ) : (
              <>
                <div className="step-header" style={{ marginBottom: 28 }}>
                  <h1 style={{ fontSize: "1.6rem", color: "var(--color-surface, #fff)" }}>
                    {spec.formTitle}
                  </h1>
                  <p style={{ fontSize: "1rem", color: "var(--color-gold, #D4AF37)", fontWeight: 600 }}>
                    {spec.formSubtitle}
                  </p>
                </div>

                <form id="generiqueForm" onSubmit={handleSubmit} noValidate>
                  <style>{`
                    .tunnel-step-content:not(.active) { display: none !important; }
                    .tunnel-step-content.active { display: block !important; }
                  `}</style>
                  {spec.steps.map((stepDef) => (
                    <div
                      key={stepDef.id}
                      className={"tunnel-step-content" + (step === stepDef.id ? " active" : "")}
                      data-step={stepDef.id}
                      style={{ display: step === stepDef.id ? "block" : "none" }}
                    >
                      <section className="form-section">
                        <h2 className="form-section-title">
                          <span className="form-section-num">{stepDef.id}</span> {stepDef.title}
                        </h2>
                        {stepDef.description && <p className="section-intro">{stepDef.description}</p>}

                        {/* Champs texte / select / textarea / date / checkbox */}
                        {stepDef.fields?.filter((f) => f.name !== "gamme" && f.name !== "pack" && isFieldVisible(f, form)).map((field) => {
                          const fieldId = "step-" + stepDef.id + "-" + field.name;
                          const isRCCNNIU = field.name === "rccm" || field.name === "niu";
                          const isRCCNNIURequired = isRCCNNIU && spec.rccmNiuConditional && isCreationStructure;
                          const fieldRequired = isRCCNNIU ? isRCCNNIURequired : isFieldRequired(field, form);
                          return (
                            <div key={field.name} className="form-group">
                              <label htmlFor={fieldId}>
                                {field.label} {fieldRequired && <em className="req">*</em>}
                                {field.hint && <span className="field-hint" style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", marginLeft: 6 }}>{field.hint}</span>}
                              </label>
                              {field.type === "select" ? (
                                <select
                                  id={fieldId}
                                  name={field.name}
                                  className={`form-control ${fieldErrors[field.name] ? "error" : ""}`}
                                  required={fieldRequired}
                                  value={form[field.name] || ""}
                                  onChange={(e) => set(field.name, e.target.value)}
                                >
                                  <option value="">{field.placeholder || "Sélectionner"}</option>
                                  {field.options?.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              ) : field.type === "textarea" ? (
                                <textarea
                                  id={fieldId}
                                  name={field.name}
                                  className={`form-control ${fieldErrors[field.name] ? "error" : ""}`}
                                  required={fieldRequired}
                                  placeholder={field.placeholder}
                                  value={form[field.name] || ""}
                                  onChange={(e) => set(field.name, e.target.value)}
                                  rows={field.rows || 3}
                                />
                              ) : field.type === "date" ? (
                                <input
                                  type="date"
                                  id={fieldId}
                                  name={field.name}
                                  className={`form-control ${fieldErrors[field.name] ? "error" : ""}`}
                                  required={fieldRequired}
                                  placeholder={field.placeholder}
                                  value={form[field.name] || ""}
                                  onChange={(e) => set(field.name, e.target.value)}
                                />
                              ) : field.type === "checkbox" ? (
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                                  <input
                                    type="checkbox"
                                    id={fieldId}
                                    name={field.name}
                                    checked={form[field.name] === true}
                                    onChange={(e) => set(field.name, e.target.checked)}
                                  />
                                  <label htmlFor={fieldId}>{field.label}</label>
                                </div>
                              ) : (
                                <input
                                  type={field.type}
                                  id={fieldId}
                                  name={field.name}
                                  className={`form-control ${fieldErrors[field.name] ? "error" : ""}`}
                                  required={fieldRequired}
                                  placeholder={field.placeholder}
                                  value={form[field.name] || ""}
                                  onChange={(e) => set(field.name, e.target.value)}
                                />
                              )}
                              {fieldErrors[field.name] && (
                                <span className="error-text">{fieldErrors[field.name][0]}</span>
                              )}
                            </div>
                          );
                        })}

                        {/* #3 Dropzones de fichiers (KYC, logo, etc.) */}
                        {stepDef.files?.map((file) => (
                          <DropzoneGen
                            key={file.id}
                            field={file}
                            file={form.files?.[file.id]}
                            onFileChange={(f) =>
                              set("files", { ...form.files, [file.id]: f })
                            }
                            dragOver={dragOver}
                            onDragOver={setDragOver}
                            onDragLeave={() => setDragOver(null)}
                            onDrop={(files) =>
                              set("files", {
                                ...form.files,
                                [file.id]: files[0],
                              })
                            }
                          />
                        ))}

                        {/* #2 Champ formeAutre conditionnel (domiciliation) */}
                        {spec.formeAutre && form.formeJuridique === "Autre" && (
                          <div className="form-group" id={"step-" + stepDef.id + "-forme-autre-group"}>
                            <label htmlFor={"step-" + stepDef.id + "-forme_autre"}>Précisez la forme juridique</label>
                            <input
                              type="text"
                              id={"step-" + stepDef.id + "-forme_autre"}
                              name="formeAutre"
                              className="form-control"
                              placeholder="Autre forme juridique"
                              value={form.formeAutre || ""}
                              onChange={(e) => set("formeAutre", e.target.value)}
                            />
                          </div>
                        )}

                        {/* Radios (#21 radio-pill style) */}
                        {stepDef.radios?.map((radio) => (
                          <div key={radio.id} className="form-group">
                            <label className="radio-pill">
                              <input
                                type="radio"
                                name={"_radio_" + stepDef.id}
                                id={"step-" + stepDef.id + "-radio-" + radio.id}
                                value={radio.id}
                                checked={form["_radio_" + stepDef.id] === radio.id}
                                onChange={() => set("_radio_" + stepDef.id, radio.id)}
                              />
                              {radio.label}
                              {radio.desc && <span className="radio-desc" style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", marginLeft: 6 }}>{radio.desc}</span>}
                            </label>
                          </div>
                        ))}

                        {/* Checkboxes de l'étape (CGV, cadre, exactitude, etc.) */}
                        {stepDef.checkboxes && stepDef.checkboxes.length > 0 && (
                          <div className="checkbox-group" style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
                            {stepDef.checkboxes.map((cb) => (
                              <label key={cb.name} className="checkbox-line validation-line" style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 10, cursor: "pointer" }}>
                                <input
                                  type="checkbox"
                                  id={"step-" + stepDef.id + "-" + cb.name}
                                  name={cb.name}
                                  required={cb.required}
                                  checked={form[cb.name] === true}
                                  onChange={(e) => set(cb.name, e.target.checked)}
                                />
                                <span style={{ fontSize: "0.95rem", lineHeight: 1.4 }}>{cb.label}</span>
                              </label>
                            ))}
                            {fieldErrors && Object.keys(fieldErrors).length > 0 && (
                              <div id="form-errors" className="form-errors" style={{ display: "block", marginTop: 12 }}>
                                <strong>Erreurs :</strong>
                                <ul style={{ marginTop: 6, paddingLeft: 20 }}>
                                  {Object.entries(fieldErrors).map(([k, msgs]) => (
                                    <li key={k}>{msgs[0]}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* #7 Sélecteur gamme (cartes cliquables) — uniquement sur l'étape qui a des champs gamme/pack */}
                        {spec.gammes && spec.gammes.length > 0 && stepDef.fields?.some((f) => f.name === "gamme" || f.name === "pack") && (
                          <>
                            <div className="form-group">
                              <label>Gamme <em className="req">*</em></label>
                              <div className="gamme-grid">
                                {spec.gammes.map((g) => (
                                  <div
                                    key={g.id}
                                    className={
                                      "selectable-card gamme-card" +
                                      (form.gamme === g.id ? " selected" : "")
                                    }
                                    id={"step-" + stepDef.id + "-gamme-" + g.id}
                                    onClick={() => handleGammeChange(g.id)}
                                  >
                                    {g.badge && <span className="card-badge">{g.badge}</span>}
                                    <h4>{g.title || g.label}</h4>
                                    {g.desc && <p className="card-desc">{g.desc}</p>}
                                  </div>
                                ))}
                              </div>
                            </div>
                            <div className="form-group" id={"step-" + stepDef.id + "-pack-select-group"}>
                              <label htmlFor={"step-" + stepDef.id + "-pack"}>Pack <em className="req">*</em></label>
                              <select
                                id={"step-" + stepDef.id + "-pack"}
                                name="pack"
                                className="form-control"
                                required
                                value={form.pack || ""}
                                onChange={(e) => set("pack", e.target.value)}
                              >
                                <option value="" disabled>Sélectionner le pack</option>
                                {(spec.gammes?.find((g) => g.id === form.gamme)?.packs || [])
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.label} ({fmtFCFA(p.priceFCFA)} / mois)
                                    </option>
                                  ))}
                              </select>
                              <small className="field-hint">Sélectionnez le pack adapté à votre gamme.</small>
                            </div>

                            {/* Détail du pack */}
                            {currentPack && (
                              <div className="pack-detail" id={"step-" + stepDef.id + "-pack-detail"} style={{ display: "block" }}>
                                <div className="pack-detail-head">
                                  <div>
                                    {currentPack.badge && <span className="pack-detail-badge">{currentPack.badge}</span>}
                                    <h4 id={"step-" + stepDef.id + "-pack-name"}>{currentPack.label}</h4>
                                    {currentPack.usd && (
                                      <p className="pack-detail-usd" id={"step-" + stepDef.id + "-pack-usd"}>
                                        {currentPack.usd} $ / mois
                                      </p>
                                    )}
                                  </div>
                                  <div className="pack-detail-price" id={"step-" + stepDef.id + "-pack-price"}>
                                    {fmtFCFA(currentPack.priceFCFA)} / mois
                                  </div>
                                </div>
                                <ul className="pack-detail-features" id={"step-" + stepDef.id + "-pack-features"}>
                                  {(currentPack.features?.[locale] || []).map((f, i) => (
                                    <li key={i}>{f}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </>
                        )}

                        {/* #10 Options multiples avec descriptions */}
                        {stepDef.options && stepDef.options.length > 0 && (
                          <div className="options-grid">
                            <label className="option-label">Options complémentaires :</label>
                            <div className="options-list">
                              {stepDef.options.map((opt) => (
                                <label key={opt.id} className="option-item">
                                  <input
                                    type="checkbox"
                                    value={opt.id}
                                    name={"opt-" + stepDef.id + "-" + opt.id}
                                    checked={form.options?.includes(opt.id)}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      set(
                                        "options",
                                        checked
                                          ? [...form.options, opt.id]
                                          : form.options.filter((o: string) => o !== opt.id)
                                      );
                                    }}
                                  />
                                  {opt.label}
                                  {opt.desc && <span className="option-desc"> — {opt.desc}</span>}
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </section>

                      {/* Erreurs de validation de l'étape (affichées sur toutes les étapes) */}
                      {errors.length > 0 && (
                        <div id={"step-errors-" + stepDef.id} className="form-errors" style={{ display: "block", marginTop: 16, marginBottom: 16, padding: 12, background: "#fdecea", border: "1px solid #e74c3c", borderRadius: 8, color: "#c0392b" }}>
                          <strong style={{ display: "block", marginBottom: 6 }}>⚠ Veuillez corriger les erreurs suivantes avant de continuer :</strong>
                          <ul style={{ marginTop: 0, paddingLeft: 20, marginBottom: 0 }}>
                            {errors.map((m, i) => (
                              <li key={i}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* #5 Checkbox noImmat (domiciliation) */}
                      {spec.noImmat && stepDef.id === 1 && (
                        <div
                          className="form-group"
                          id={"step-" + stepDef.id + "-noimmat"}
                          style={{
                            background: "var(--color-bg-alt)",
                            padding: "12px 14px",
                            borderRadius: 8,
                            border: "1px dashed var(--color-border)",
                            marginTop: 16,
                          }}
                        >
                          <label
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 12,
                              fontSize: "0.9rem",
                              textTransform: "none",
                              letterSpacing: 0,
                              fontWeight: 500,
                              cursor: "pointer",
                              marginBottom: 4,
                            }}
                          >
                            <input
                              type="checkbox"
                              id={"step-" + stepDef.id + "-noimmat-checkbox"}
                              name="noImmat"
                              className="fp-check"
                              style={{ marginTop: 3 }}
                              checked={form.noImmat}
                              onChange={(e) => handleNoImmat(e.target.checked)}
                            />
                            <span>Je n'ai pas encore de RCCM / NIU</span>
                          </label>
                        </div>
                      )}

                      <div className="btn-group">
                        {stepDef.id > 1 && (
                          <button type="button" className="btn btn-outline" onClick={() => domPrev()}>
                            {t.btnBack || "← Précédent"}
                          </button>
                        )}
                        {stepDef.id < TOTAL_STEPS ? (
                          <button type="button" className="btn btn-primary" onClick={domNext} disabled={stepDef.id !== step}>
                            {t.btnContinue || "Suivant →"}
                          </button>
                        ) : null}
                      </div>

                      {/* Dernière étape : PAS de facture ni de bouton payer avec prix — CTA "Procéder à la Signature" à la place */}
                      {step === TOTAL_STEPS && spec.invoiceDetail && (false as boolean) && (
                        <div
                          id="invoiceBox"
                          className="invoice-box"
                          style={{
                            background: "var(--color-bg-main)",
                            border: "1px solid var(--color-border)",
                            borderRadius: 12,
                            padding: 28,
                            marginBottom: 24,
                            color: "var(--color-heading, #15294D)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              flexWrap: "wrap",
                              gap: 16,
                              borderBottom: "2px solid var(--color-primary)",
                              paddingBottom: 16,
                              marginBottom: 20,
                            }}
                          >
                            <div>
                              <strong style={{ fontSize: "1.15rem", color: "var(--color-heading)" }}>
                                {spec.invoiceDetail.companyName || "FEDPAWA CORPORATE SOLUTIONS SARL"}
                              </strong>
                              <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                                {spec.invoiceDetail.companyNiu && <>{`NIU : ${spec.invoiceDetail.companyNiu}<br />`}</>}
                                {spec.invoiceDetail.companyRccm && <>{`RCCM : ${spec.invoiceDetail.companyRccm}<br />`}</>}
                                {spec.invoiceDetail.companyAddress && <>{`Siège Social : ${spec.invoiceDetail.companyAddress}<br />`}</>}
                                {spec.invoiceDetail.companyPhone && spec.invoiceDetail.companyEmail && <>{
                                  `${spec.invoiceDetail.companyPhone} · ${spec.invoiceDetail.companyEmail}`
                                }</>}
                              </div>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <div style={{ fontWeight: 700, fontSize: "1rem" }}>
                                {spec.invoiceDetail.invoiceLabel || "Facture proforma"}
                              </div>
                              {invoice && (
                                <>
                                  <div style={{ fontSize: "0.85rem" }}>
                                    {spec.invoiceDetail.invoiceNumLabel || "N°"} {invoice.num}
                                  </div>
                                  <div style={{ fontSize: "0.85rem" }}>
                                    {spec.invoiceDetail.invoiceDateLabel || "Date"} {invoice.dateStr}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              flexWrap: "wrap",
                              gap: 12,
                              marginBottom: 20,
                              fontSize: "0.9rem",
                            }}
                          >
                            <div>
                              <strong>{spec.invoiceDetail.billedToLabel || "Facturé à"}</strong>
                              <br />
                              {form.nomComplet || "Client"}
                              <br />
                              {form.email}
                              <br />
                              {form.telephone}
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <strong>{spec.invoiceDetail.serviceLabel || "Prestation"}</strong>
                              <br />
                              {spec.invoiceDetail.serviceLine}
                              <br />
                              {spec.invoiceDetail.periodLabel && form.periodicite && (
                                <>
                                  <br />
                                  {spec.invoiceDetail.periodLabel} {form.periodicite}
                                </>
                              )}
                            </div>
                          </div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem", marginBottom: 8 }}>
                            <thead>
                              <tr style={{ background: "var(--color-bg-alt)" }}>
                                <th style={{ textAlign: "left", padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                  {spec.invoiceDetail.designationLabel || "Désignation"}
                                </th>
                                <th style={{ textAlign: "right", padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                  {spec.invoiceDetail.amountLabel || "Montant"}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td style={{ padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                  {currentPack ? currentPack.label + " — " + spec.invoiceDetail.serviceLine : spec.invoiceDetail.serviceLine} ({form.periodicite || "mensuel"})
                                </td>
                                <td style={{ textAlign: "right", padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                  {fmtFCFA(totalPrice)}
                                </td>
                              </tr>
                              <tr style={{ background: "var(--color-bg-alt)", fontWeight: 700 }}>
                                <td style={{ padding: "12px 10px" }}>{spec.invoiceDetail.totalLabel || "Total"}</td>
                                <td style={{ textAlign: "right", padding: "12px 10px" }}>
                                  {fmtFCFA(totalPrice)}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                          <p style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginTop: 10 }}>
                            {spec.invoiceDetail.footer || ""} {totalPrice.toLocaleString("fr-FR")} {spec.invoiceDetail.footerEnd || ""}
                          </p>
                        </div>
                      )}
                      {step === TOTAL_STEPS && (
                        <div style={{ marginTop: 16 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-block"
                            onClick={handleSubmit}
                          >
                            Procéder à la Signature →
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {step === TOTAL_STEPS && !spec.steps.some((s) => s.id === TOTAL_STEPS) && (
                    <div className="tunnel-step-content active" data-step={TOTAL_STEPS}>
                      <section className="form-section">
                        <h2 className="form-section-title">
                          <span className="form-section-num">{TOTAL_STEPS}</span>
                          {spec.steps.find((s) => s.id === TOTAL_STEPS)?.title || "Validation & Signature"}
                        </h2>

                        <div className="checkbox-group">
                          {(spec.checkboxes || [
                            { name: "chkCgv", label: "J'accepte les Conditions Générales de Vente", required: true },
                            { name: "chkCadre", label: "J'accepte le cadre contractuel", required: true },
                            { name: "chkExactitude", label: "Je certifie l'exactitude des informations", required: true },
                          ]).map((cb) => (
                            <label key={cb.name} className="checkbox-line validation-line">
                              <input
                                type="checkbox"
                                id={"step-" + TOTAL_STEPS + "-" + cb.name}
                                name={cb.name}
                                required={cb.required}
                                checked={form[cb.name]}
                                onChange={(e) => set(cb.name, e.target.checked)}
                              />
                              {cb.label}
                            </label>
                          ))}
                          {errors.length > 0 && (
                            <div id="form-errors" className="form-errors" style={{ display: "block", marginTop: 12 }}>
                              <strong>Erreurs :</strong>
                              <ul style={{ marginTop: 6, paddingLeft: 20 }}>
                                {errors.map((m, i) => (
                                  <li key={i}>{m}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {/* #13 Facture proforma détaillée — RETIRÉE de la dernière étape (CTA signature à la place) */}
                        {spec.invoiceDetail && (false as boolean) && (
                          <div
                            id="invoiceBox"
                            className="invoice-box"
                            style={{
                              background: "var(--color-bg-main)",
                              border: "1px solid var(--color-border)",
                              borderRadius: 12,
                              padding: 28,
                              marginBottom: 24,
                              color: "var(--color-heading, #15294D)",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                                gap: 16,
                                borderBottom: "2px solid var(--color-primary)",
                                paddingBottom: 16,
                                marginBottom: 20,
                              }}
                            >
                              <div>
                                <strong style={{ fontSize: "1.15rem", color: "var(--color-heading)" }}>
                                  {spec.invoiceDetail.companyName || "FEDPAWA CORPORATE SOLUTIONS SARL"}
                                </strong>
                                <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                                  {spec.invoiceDetail.companyNiu && <>{`NIU : ${spec.invoiceDetail.companyNiu}<br />`}</>}
                                  {spec.invoiceDetail.companyRccm && <>{`RCCM : ${spec.invoiceDetail.companyRccm}<br />`}</>}
                                  {spec.invoiceDetail.companyAddress && <>{`Siège Social : ${spec.invoiceDetail.companyAddress}<br />`}</>}
                                  {spec.invoiceDetail.companyPhone && spec.invoiceDetail.companyEmail && <>{
                                    `${spec.invoiceDetail.companyPhone} · ${spec.invoiceDetail.companyEmail}`
                                  }</>}
                                </div>
                              </div>
                              <div style={{ textAlign: "right" }}>
                                <div style={{ fontWeight: 700, fontSize: "1rem" }}>
                                  {spec.invoiceDetail.invoiceLabel || "Facture proforma"}
                                </div>
                                {invoice && (
                                  <>
                                    <div style={{ fontSize: "0.85rem" }}>
                                      {spec.invoiceDetail.invoiceNumLabel || "N°"} {invoice.num}
                                    </div>
                                    <div style={{ fontSize: "0.85rem" }}>
                                      {spec.invoiceDetail.invoiceDateLabel || "Date"} {invoice.dateStr}
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                                gap: 12,
                                marginBottom: 20,
                                fontSize: "0.9rem",
                              }}
                            >
                              <div>
                                <strong>{spec.invoiceDetail.billedToLabel || "Facturé à"}</strong>
                                <br />
                                {form.nomComplet || "Client"}
                                <br />
                                {form.email}
                                <br />
                                {form.telephone}
                              </div>
                              <div style={{ textAlign: "right" }}>
                                <strong>{spec.invoiceDetail.serviceLabel || "Prestation"}</strong>
                                <br />
                                {spec.invoiceDetail.serviceLine}
                                <br />
                                {spec.invoiceDetail.periodLabel && form.periodicite && (
                                  <>
                                    <br />
                                    {spec.invoiceDetail.periodLabel} {form.periodicite}
                                  </>
                                )}
                              </div>
                            </div>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem", marginBottom: 8 }}>
                              <thead>
                                <tr style={{ background: "var(--color-bg-alt)" }}>
                                  <th style={{ textAlign: "left", padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                    {spec.invoiceDetail.designationLabel || "Désignation"}
                                  </th>
                                  <th style={{ textAlign: "right", padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                    {spec.invoiceDetail.amountLabel || "Montant"}
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                <tr>
                                  <td style={{ padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                    {currentPack ? currentPack.label + " — " + spec.invoiceDetail.serviceLine : spec.invoiceDetail.serviceLine} ({form.periodicite || "mensuel"})
                                  </td>
                                  <td style={{ textAlign: "right", padding: 10, borderBottom: "1px solid var(--color-border)" }}>
                                    {fmtFCFA(totalPrice)}
                                  </td>
                                </tr>
                                <tr style={{ background: "var(--color-bg-alt)", fontWeight: 700 }}>
                                  <td style={{ padding: "12px 10px" }}>{spec.invoiceDetail.totalLabel || "Total"}</td>
                                  <td style={{ textAlign: "right", padding: "12px 10px" }}>
                                    {fmtFCFA(totalPrice)}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                            <p style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginTop: 10 }}>
                              {spec.invoiceDetail.footer || ""} {totalPrice.toLocaleString("fr-FR")} {spec.invoiceDetail.footerEnd || ""}
                            </p>
                          </div>
                        )}

                        {/* Facture simplifiée — RETIRÉE de la dernière étape */}
                        {!spec.invoiceDetail && spec.invoice && (false as boolean) && (
                          <div className="invoice-summary" style={{ marginTop: 24, padding: 16, background: "#fdfcf9", borderRadius: 8, border: "1px solid rgba(212,175,55,0.2)" }}>
                            <div style={{ fontWeight: 700, marginBottom: 8, fontSize: "0.9rem", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                              {spec.invoice.label}
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 4 }}>
                              <span>Date :</span>
                              <span>{new Date().toLocaleDateString("fr-FR")}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 4 }}>
                              <span>Prestation :</span>
                              <span>{spec.invoice.serviceLine}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 8 }}>
                              <span>Montant :</span>
                              <span>{fmtFCFA(totalPrice)}</span>
                            </div>
                          </div>
                        )}

                        {spec.devisMessage && (
                          <div style={{ marginTop: 16, padding: 12, background: "#fdfcf9", borderRadius: 8, border: "1px solid rgba(212,175,55,0.2)", fontSize: "0.85rem" }}>
                            {spec.devisMessage}
                          </div>
                        )}

                        {/* Bouton de validation finale — crée le dossier via l'API et redirige vers le flux Signature → Paiement */}
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          style={{ marginTop: 16 }}
                          onClick={handleSubmit}
                        >
                          Procéder à la Signature →
                        </button>
                      </section>
                    </div>
                  )}
                </form>
              </>
            )}
          </div>

          {/* #14 Sidebar récapitulatif détaillé */}
          {!showSuccess && (spec.invoiceDetail || spec.gammes || spec.invoice) && (
            <aside className="order-summary">
              <div className="summary-header">
                <h3>Récapitulatif</h3>
              </div>
              <div style={{ padding: "12px 0" }}>
                {currentPack && (
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #eee" }}>
                    <span>{currentPack.label}</span>
                    <span>{fmtFCFA(currentPack.priceFCFA)}</span>
                  </div>
                )}
                {!currentPack && spec.invoice && (
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #eee" }}>
                    <span>{spec.invoice.serviceLine}</span>
                    <span>{fmtFCFA(totalPrice)}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                  <span>Périodicité</span>
                  <span>{form.periodicite || "mensuel"}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontWeight: 700 }}>
                  <span>Total</span>
                  <span>{fmtFCFA(totalPrice)}</span>
                </div>
                {form.options && form.options.length > 0 && (
                  <div style={{ padding: "6px 0" }}>
                    <span style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>{form.options.length} option(s) sélectionnée(s)</span>
                  </div>
                )}
              </div>
              <div className="summary-divider" />
              <div style={{ padding: "6px 0", fontWeight: 700 }}>
                <span>Total à payer</span>
                <span style={{ float: "right" }}>{fmtFCFA(totalPrice)}</span>
              </div>
              <div className="summary-secure-badge" style={{ marginTop: 10 }}>
                <svg
                  viewBox="0 0 24 24"
                  width={16}
                  height={16}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>{" "}
                <span style={{ fontSize: "0.85rem" }}>Paiement sécurisé</span>
              </div>
            </aside>
          )}
        </div>
      </div>

      {showResumeModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(8,12,24,0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div role="dialog" aria-modal="true" aria-label="Reprise de brouillon" style={{ background: "var(--color-bg-main)", borderRadius: 14, maxWidth: 520, width: "100%", padding: 28, boxShadow: "0 20px 60px rgba(0,0,0,0.3)", border: "1px solid var(--color-border)", overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <h3 style={{ fontSize: "1.1rem", marginBottom: 8 }}>Reprise de votre progression</h3>
            <p style={{ fontSize: "0.88rem", color: "var(--color-text-muted)", lineHeight: 1.55, marginBottom: 18 }}>
              Vous avez une progression enregistrée. Voulez-vous la reprendre ou recommencer ?
            </p>
            <div style={{ display: "grid", gap: 10 }}>
              <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={resumeDraft}>
                Reprendre
              </button>
              <button type="button" className="btn btn-outline" style={{ width: "100%" }} onClick={restartDraft}>
                Recommencer
              </button>
            </div>
          </div>
        </div>
      )}

      {smartModal !== "closed" && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(8,12,24,0.55)", backdropFilter: "blur(2px)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div role="dialog" aria-modal="true" style={{ background: "var(--color-bg-main)", borderRadius: 14, maxWidth: 520, width: "100%", padding: 28, boxShadow: "0 20px 60px rgba(0,0,0,0.3)", border: "1px solid var(--color-border)" }}>
            <h3 style={{ marginBottom: 10 }}>{t.smartTitle}</h3>
            <p style={{ fontSize: "0.92rem", color: "var(--color-text-muted)", lineHeight: 1.55, marginBottom: 22 }}>
              {smartModal === "open" ? t.smartText : t.smartNoText}
            </p>
            <div style={{ display: "grid", gap: 10 }}>
              <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={() => (window.location.href = routes.creationEntreprise)}>
                {t.smartYes}
              </button>
              {smartModal === "open" ? (
                <button type="button" className="btn btn-outline" style={{ width: "100%" }} onClick={() => setSmartModal("blocked")}>
                  {t.smartNo}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" style={{ width: "100%", marginTop: 10 }} onClick={() => (window.location.href = routes.creationEntreprise)}>
                  {t.smartUnderstood}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Debug dialog — affiche tous les messages des étapes en cumul (petite police) */}
      {debugDialogOpen && debugDialog.length > 0 && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(8,12,24,0.7)", backdropFilter: "blur(2px)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "rgba(212, 175, 55, 0.05)", borderRadius: 14, maxWidth: 700, width: "100%", maxHeight: "80vh", padding: 0, boxShadow: "0 20px 60px rgba(0,0,0,0.4)", border: "3px solid #D4AF37", overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: 20, borderBottom: "1px solid var(--color-border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem" }}>FULL DEBUG DATAS ({debugDialog.length} étapes)</h3>
              <button type="button" onClick={() => setDebugDialogOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.5rem", lineHeight: 1, padding: 0, color: "var(--color-text-muted)" }}>&times;</button>
            </div>
            <div style={{ padding: 0, overflowY: "auto", flex: 1 }}>
              {debugDialog.map((entry, i) => (
                <div key={i} style={{ padding: 16, borderBottom: "1px solid var(--color-border)" }}>
                  <div style={{ fontWeight: "bold", fontSize: "0.8rem", color: "var(--color-accent)", marginBottom: 4 }}>{entry.title}</div>
                  <pre style={{ margin: 0, fontSize: "0.7rem", lineHeight: 1.4, whiteSpace: "pre-wrap", wordBreak: "break-all", color: "var(--color-text)" }}>{entry.message}</pre>
                </div>
              ))}
            </div>
            <div style={{ padding: "16px 20px", borderTop: "1px solid var(--color-border)", display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-outline" onClick={() => {
                navigator.clipboard.writeText(debugDialog.map(e => e.message).join("\n\n---\n\n")).then(() => setDebugDialog([]));
              }}>
                COPIER TOUT
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setDebugDialogOpen(false)}>
                FERMER
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}