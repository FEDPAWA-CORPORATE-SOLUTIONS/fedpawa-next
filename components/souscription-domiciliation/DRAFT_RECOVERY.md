# Spécification cible — Draft Recovery (Signature → Paiement)

**Composant :** `SouscriptionNouveauFlux.tsx`
**Dossier :** `/root/FEDPAWA-CODEBASE/fedpawa-next/components/souscription-domiciliation/`
**Fichier source :** `SouscriptionNouveauFlux.tsx`
**Statut :** Spécification cible (comportement attendu idéal, pas état actuel du code)
**Version :** 1.0
**Date :** 2026-11-27

---

## 1. Objectif de ce document

Ce document définit le **comportement attendu idéal** du système de récupération de brouillon (Draft Recovery) dans le composant de signature et paiement (`SouscriptionNouveauFlux.tsx`). Il sert de référence pour toute future session (humaine ou IA) afin de comparer le code réel à cet idéal et détecter toute régression ou retour en arrière circulaire.

Si le code dévie de ce qui est décrit ci-dessous, c'est une régression à corriger.

---

## 2. Contexte et rôle du composant

Ce composant gère la deuxième étape du parcours de souscription : **Signature électronique → Paiement**. Le formulaire de saisie a été retiré de ce composant ; il est géré exclusivement par `GeneriqueFormulaire` (page `/souscription/domiciliation`).

Ce composant ne gère plus que :
- Signature électronique (OpenSign + OTP)
- Paiement (Campay Mobile Money)
- Récupération des données du draft depuis l'API backend et depuis le localStorage

---

## 3. Clés de stockage localStorage

| Clé | Valeur | Rôle |
|-----|--------|------|
| `DRAFT_KEY` | `"souscription_domiciliation_draft_v1"` | Clé sous laquelle le brouillon est sauvegardé dans le localStorage (étape signature/paiement). |
| `REDIRECT_DRAFT_ID_KEY` | `"fedpawa_redirect_draft_id"` | Clé contenant l'ID du draft redirigé depuis `GeneriqueFormulaire` après soumission réussie. |

---

## 4. État et variables clés (cible)

| Variable | Type | Rôle attendu |
|----------|------|--------------|
| `draftId` | `number` \| `null` | ID du draft récupéré depuis `REDIRECT_DRAFT_ID_KEY` lors de la redirection. Déclenche le chargement API. |
| `flowToken` | `string` \| `null` | Token de flux récupéré depuis l'API draft. |
| `debugDialog` | `{ title, message }` \| `null` | État du modal de debug qui remplace les `alert()`. |
| `step` | `"preview"` \| `"sign"` \| `"pay"` \| `"success"` | Étape actuelle du flux signature → paiement. |
| `form` | `SouscriptionState` | État du formulaire (données du contrat, signataire, etc.). |

---

## 5. Règle de récupération du draftId (BLOCAGE 8A) — cible

**Déclencheur :** premier rendu du composant (`useEffect` avec dépendance vide `[]`).

**Étapes attendues :**
1. Lire `localStorage.getItem(REDIRECT_DRAFT_ID_KEY)`.
2. Parser en entier (`parseInt(stored, 10)`).
3. Si `stored` existe et `draftId` est encore `null` :
   - Si l'ID parsé n'est pas NaN → appeler `setDraftId(id)` et `setStep("sign")`.
   - Appeler `localStorage.removeItem(REDIRECT_DRAFT_ID_KEY)` pour nettoyer la clé après lecture.

**Ce que cette étape ne doit PAS faire :**
- Ne pas laisser `REDIRECT_DRAFT_ID_KEY` dans le localStorage après lecture (nettoyage obligatoire).
- Ne pas charger l'API ici ; seul `setDraftId` déclenche le chargement via le deuxième `useEffect`.

---

## 6. Règle de chargement du draft depuis l'API (BLOCAGE 8B) — cible

**Déclencheur :** changement de `draftId` (`useEffect` dépendant de `draftId`).

**Étapes attendues :**
1. Si `!draftId` → retourner immédiatement (ne rien faire).
2. Appeler `apiAuthGet<Draft>(/api/v1/souscription/${draftId})`.
3. Si la réponse `d` existe et `d.status === 'ok'` :
   - Restaurer tous les champs du formulaire depuis `d.contrat_data` et `d` (voir section 6.1).
   - Appeler `setPrix(d.prix || 0)`.
   - Appeler `setFlowToken(d.flow_token || null)`.
4. Si erreur → afficher le modal de debug (BLOCAGE 8C).

### 6.1 Champs à restaurer depuis l'API (cible)

| Champ formulaire | Source dans la réponse API |
|------------------|---------------------------|
| `statutStructure` | `d.statutStructure ?? "existante"` |
| `denomination` | `d.contrat_data?.nom \|\| d.contrat_data?.denomination \|\| ""` |
| `formeJuridique` | `d.contrat_data?.formeJuridique \|\| ""` |
| `formeAutre` | `d.contrat_data?.formeAutre \|\| ""` |
| `rccm` | `d.contrat_data?.rccm \|\| ""` |
| `niu` | `d.contrat_data?.niu \|\| ""` |
| `noImmat` | `d.contrat_data?.noImmat ?? false` |
| `secteur` | `d.contrat_data?.secteur \|\| ""` |
| `description` | `d.contrat_data?.description \|\| ""` |
| `civilite` | `d.contrat_data?.civilite \|\| ""` |
| `nomComplet` | `d.contrat_data?.nomComplet \|\| d.contrat_data?.representant \|\| ""` |
| `fonction` | `d.contrat_data?.fonction \|\| d.contrat_data?.qualite \|\| ""` |
| `nationalite` | `d.contrat_data?.nationalite \|\| ""` |
| `typePiece` | `d.contrat_data?.typePiece \|\| ""` |
| `numPiece` | `d.contrat_data?.numPiece \|\| ""` |
| `email` | `d.signer_email \|\| d.contrat_data?.email \|\| ""` |
| `telephone` | `d.contrat_data?.telephone \|\| ""` |
| `adresse` | `d.contrat_data?.adresse \|\| ""` |
| `ville` | `d.contrat_data?.ville \|\| ""` |
| `pays` | `d.contrat_data?.pays \|\| "Cameroun"` |
| `gamme` | `d.pack?.startsWith("national-") ? "nationale" : "internationale"` |
| `pack` | `d.pack \|\| ""` |
| `periodicite` | `d.contrat_data?.periodicite \|\| "mensuel"` |
| `options` | `Array.isArray(d.contrat_data?.options) ? d.contrat_data.options : []` |
| `chkCgv` | `d.contrat_data?.chkCgv ?? false` |
| `chkCadre` | `d.contrat_data?.chkCadre ?? false` |
| `chkExactitude` | `d.contrat_data?.chkExactitude ?? false` |

---

## 7. Règle d'erreur API après redirection (BLOCAGE 8C) — cible

**Déclencheur :** échec de l'appel `apiAuthGet` dans le `useEffect` de chargement.

**Attendu :**
- Afficher le modal de debug avec le titre "BLOCAGE 8C — ERREUR API APRÈS REDIRECTION".
- Le message doit contenir : `draftId`, `erreur` (message de l'erreur), `statut` (statut HTTP).
- **Interdit :** utiliser `alert()`. Utiliser `setDebugDialog()`.

---

## 8. Règle de pré-remplissage depuis /me (cible)

**Déclencheur :** premier rendu (`useEffect` avec dépendance vide `[]`).

**Attendu :**
1. Appeler `fetchMe()`.
2. Si l'utilisateur est authentifié (`me.authenticated`) :
   - Pré-remplir les champs suivants depuis `me` si non déjà présents dans le formulaire :
     - `denomination` ← `me.denomination`
     - `civilite` ← `me.civilite`
     - `nomComplet` ← `me.fullName`
     - `fonction` ← `me.function`
     - `nationalite` ← `me.nationality`
     - `email` ← `me.email`
     - `telephone` ← `me.phone`
     - `adresse` ← `me.address`
     - `ville` ← `me.city`
     - `rccm` ← `me.rccm`
     - `niu` ← `me.niu`
3. En cas d'erreur → dégradation silencieuse (ne rien afficher).

---

## 9. Règle de sauvegarde du brouillon localStorage (cible)

**Déclencheur :** changement de `form`, `step`, `draftId`, `flowToken` ou `prix`.

**Conditions attendues :**
1. Si `!draftId` → retourner immédiatement (ne rien sauvegarder).
2. Construire un objet `Draft` avec :
   - `...form` (tous les champs du formulaire)
   - `step` : mapped selon l'étape actuelle (`"sign"` → 4, `"pay"` → 5, sinon 6)
   - `savedAt` : `new Date().toISOString()`
   - `signer_email` : `form.email`
   - `payer_email` : `form.email`
   - `flow_token` : `flowToken \|\| ""`
   - `statut` : `"DRAFT"`
   - `pack` : `form.pack`
   - `prix` : `prix`
   - `contrat_data` : `{ ...form }`
3. Écrire : `localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))`.

**Interdit :**
- Sauvegarder quand `draftId` est null.
- Laisser une exception bloquer l'interface (attraper et ignorer silencieusement quota/navigation privée).

---

## 10. Règle du verrou du scroll (cible)

Quand `showSuccess` est `true`, bloquer le défilement de la page :
```js
document.body.style.overflow = "hidden";
```
Nettoyage au démontage : `document.body.style.overflow = ""`.

---

## 11. Règle des alertes / debug (cible)

**Interdit :** tout appel à `window.alert()` ou `alert()` dans le composant.

**Remplacement attendu :** un modal personnalisé (`debugDialog`) avec :
- Un titre indiquant le blocage (ex: "BLOCAGE 8A — LECTURE DRAFT ID", "BLOCAGE 8B — CHARGEMENT DRAFT API", "BLOCAGE 8C — ERREUR API APRÈS REDIRECTION")
- Le message complet du debug (toutes les données pertinentes)
- Un bouton **COPIER** qui copie le message dans le presse-papiers (`navigator.clipboard.writeText`) puis ferme le modal.
- Un bouton **FERMER** qui ferme simplement le modal.

**Trois blocs de debug attendus :**
| Bloc | Titre | Moment |
|------|-------|--------|
| BLOCAGE 8A | "BLOCAGE 8A — LECTURE DRAFT ID" | Lecture de `REDIRECT_DRAFT_ID_KEY` depuis localStorage |
| BLOCAGE 8B | "BLOCAGE 8B — CHARGEMENT DRAFT API" | Réponse de l'API `/api/v1/souscription/${draftId}` |
| BLOCAGE 8C | "BLOCAGE 8C — ERREUR API APRÈS REDIRECTION" | Échec de l'appel API |

---

## 12. Anti-régressions — ce qui est INTERDIT

| Interdiction | Pourquoi |
|--------------|----------|
| Laisser `REDIRECT_DRAFT_ID_KEY` dans le localStorage après lecture | Le draftId serait relu à chaque remontage, provoquant des rechargements API répétés. |
| Utiliser `alert()` n'importe où | Remplacé par DebugDialog (modal avec COPIER/FERMER). |
| Charger l'API sans `draftId` | Appel inutile vers une URL invalide. |
| Ne pas nettoyer `REDIRECT_DRAFT_ID_KEY` après lecture | Même effet que la première interdiction. |
| Oublier de restaurer un champ du formulaire depuis `d.contrat_data` | L'utilisateur perd ses données saisies précédemment. |
| Sauvegarder le brouillon quand `draftId` est null | Écriture dans le localStorage sans clé de draft valide. |

---

## 13. Schéma de flux cible

```
Redirection depuis GeneriqueFormulaire
         │
         ▼
   localStorage contient REDIRECT_DRAFT_ID_KEY
         │
         ▼
   useEffect [] lit localStorage (BLOCAGE 8A)
         │
         ├─ stored présent && draftId null ── setDraftId(id) + setStep("sign")
         │                                    removeItem(REDIRECT_DRAFT_ID_KEY)
         │                                    → clé nettoyée du stockage
         │
         ▼
   useEffect [draftId] charge l'API (BLOCAGE 8B)
         │
         ├─ draftId null ── Ne rien faire
         ├─ API succès (status === 'ok') ── Restaurer tous les champs du formulaire
         │                                     setPrix() + setFlowToken()
         │
         └─ API erreur ── BLOCAGE 8C : modal de debug (draftId, erreur, statut)
         │
         ▼
   useEffect [] pré-remplissage depuis /me (fetchMe)
         │
         ▼
   useEffect [form, step, draftId, flowToken, prix] sauvegarde dans localStorage (DRAFT_KEY)
         │
         └─ draftId null ── Ne rien sauvegarder
```

---

## 14. Comment utiliser ce document

Ce fichier est la **spécification de référence**. Pour toute modification ou debug du composant `SouscriptionNouveauFlux.tsx` :

1. Lire ce document pour connaître le comportement attendu.
2. Lire le code source correspondant.
3. Comparer : le code réel respecte-t-il chaque règle ci-dessus ?
4. Si non → corriger le code pour le ramener à la spécification, et noter la correction dans le journal d'actions (`KORE-OS_ACTION_LOG.md`).

Ce document doit être mis à jour si le comportement cible évolue, mais uniquement après accord explicite sur le nouveau comportement.

---
