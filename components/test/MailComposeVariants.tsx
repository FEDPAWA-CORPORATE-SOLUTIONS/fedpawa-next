"use client";

import React, { useState } from "react";

export function MailComposeVariants() {
  const [textA, setTextA] = useState("");
  const [textB, setTextB] = useState("");
  const [textC, setTextC] = useState("");
  const [textD, setTextD] = useState("");
  const [textE, setTextE] = useState("");
  const [textF, setTextF] = useState("");

  return (
    <div style={{ padding: "40px", maxWidth: "900px", margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
      <h1>Test d'orientation d'écriture — Variantes de composant</h1>
      <p style={{ color: "#666", marginBottom: "30px" }}>
        Testez chaque variante en écrivant du texte. Si le texte s'écrit de droite à gauche (arabe), notez quelle variante est affectée.
      </p>

      {/* Variante A : textarea simple */}
      <section style={{ marginBottom: "30px", border: "1px solid #ddd", padding: "20px", borderRadius: "8px" }}>
        <h3 style={{ marginTop: 0 }}>A — textarea simple (pas de dir)</h3>
        <textarea
          style={{ width: "100%", height: "120px", fontSize: "16px" }}
          placeholder="Tapez ici..."
          value={textA}
          onChange={(e) => setTextA(e.target.value)}
        />
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Valeur actuelle : "{textA}"</p>
      </section>

      {/* Variante B : contentEditable sans dir */}
      <section style={{ marginBottom: "30px", border: "1px solid #ddd", padding: "20px", borderRadius: "8px" }}>
        <h3 style={{ marginTop: 0 }}>B — contentEditable sans dir</h3>
        <div
          contentEditable={true}
          style={{
            width: "100%",
            height: "120px",
            border: "1px solid #ccc",
            padding: "10px",
            fontSize: "16px",
            outline: "none",
          }}
          onInput={(e) => setTextB((e.target as HTMLElement).innerHTML)}
          dangerouslySetInnerHTML={{ __html: textB }}
        />
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Valeur actuelle : "{textB}"</p>
      </section>

      {/* Variante C : contentEditable avec dir="ltr" */}
      <section style={{ marginBottom: "30px", border: "1px solid #ddd", padding: "20px", borderRadius: "8px" }}>
        <h3 style={{ marginTop: 0 }}>C — contentEditable dir="ltr"</h3>
        <div
          contentEditable={true}
          dir="ltr"
          style={{
            width: "100%",
            height: "120px",
            border: "1px solid #ccc",
            padding: "10px",
            fontSize: "16px",
            outline: "none",
          }}
          onInput={(e) => setTextC((e.target as HTMLElement).innerHTML)}
          dangerouslySetInnerHTML={{ __html: textC }}
        />
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Valeur actuelle : "{textC}"</p>
      </section>

      {/* Variante D : contentEditable avec dir et style direction */}
      <section style={{ marginBottom: "30px", border: "1px solid #ddd", padding: "20px", borderRadius: "8px" }}>
        <h3 style={{ marginTop: 0 }}>D — contentEditable dir="ltr" + direction: ltr</h3>
        <div
          contentEditable={true}
          dir="ltr"
          style={{
            width: "100%",
            height: "120px",
            border: "1px solid #ccc",
            padding: "10px",
            fontSize: "16px",
            outline: "none",
            direction: "ltr",
          }}
          onInput={(e) => setTextD((e.target as HTMLElement).innerHTML)}
          dangerouslySetInnerHTML={{ __html: textD }}
        />
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Valeur actuelle : "{textD}"</p>
      </section>

      {/* Variante E : textarea avec dir="ltr" explicite */}
      <section style={{ marginBottom: "30px", border: "1px solid #ddd", padding: "20px", borderRadius: "8px" }}>
        <h3 style={{ marginTop: 0 }}>E — textarea dir="ltr"</h3>
        <textarea
          dir="ltr"
          style={{ width: "100%", height: "120px", fontSize: "16px" }}
          placeholder="Tapez ici..."
          value={textE}
          onChange={(e) => setTextE(e.target.value)}
        />
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Valeur actuelle : "{textE}"</p>
      </section>

      {/* Variante F : texte en dur pour vérifier l'affichage */}
      <section style={{ marginBottom: "30px", border: "1px solid #ddd", padding: "20px", borderRadius: "8px" }}>
        <h3 style={{ marginTop: 0 }}>F — Texte en dur (pas de saisie)</h3>
        <div
          contentEditable={true}
          dir="ltr"
          style={{
            width: "100%",
            height: "80px",
            border: "1px solid #ccc",
            padding: "10px",
            fontSize: "16px",
            outline: "none",
            direction: "ltr",
          }}
          dangerouslySetInnerHTML={{ __html: "Bonjour tout le monde — Test de gauche à droite" }}
        />
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Ce texte devrait s'afficher de gauche à droite.</p>
      </section>

      <hr style={{ margin: "40px 0" }} />
      <p style={{ fontSize: "0.9rem", color: "#333" }}>
        <strong>Instructions :</strong> Écrivez "Salut à tous !" dans chaque variante et observez si le texte s'affiche correctement de gauche à droite. Notez laquelle (ou lesquelles) présente le problème d'inversion.
      </p>
    </div>
  );
}
