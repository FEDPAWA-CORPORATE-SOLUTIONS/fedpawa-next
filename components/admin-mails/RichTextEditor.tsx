"use client";

import React, { useCallback, useRef } from "react";

export interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/**
 * Éditeur de texte basé sur un <textarea> (pas de contentEditable).
 * Les boutons de formatage insèrent du texte formaté (markdown-like)
 * à la position du curseur, ou enveloppent la sélection actuelle.
 * Le texte est stocké en brut, sans HTML, sans caractères de contrôle
 * bidirectionnels qui pourraient forcer une orientation RTL.
 */
export function RichTextEditor({ value, onChange, className }: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /** Supprime les caractères de contrôle bidirectionnels Unicode. */
  const sanitizeBidiChars = useCallback((text: string): string =>
    text.replace(/[\u202A-\u202E\u200E\u200F]/g, ""), []);

  /** Insère du texte à la position du curseur, ou remplace la sélection. */
  const insertAtCursor = useCallback((insertText: string, wrapSelection: boolean = false) => {
    const el = textareaRef.current;
    if (!el) return;

    const safeText = sanitizeBidiChars(insertText);
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const currentValue = el.value;

    let newValue: string;
    let newCursorPos: number;

    if (wrapSelection && start !== end) {
      // Envelopper la sélection
      const before = currentValue.slice(0, start);
      const selected = currentValue.slice(start, end);
      const after = currentValue.slice(end);
      newValue = before + safeText.replace("{selection}", selected) + after;
      newCursorPos = start + safeText.length;
    } else {
      // Insérer à la position du curseur
      newValue = currentValue.slice(0, start) + safeText + currentValue.slice(end);
      newCursorPos = start + safeText.length;
    }

    el.value = newValue;
    el.selectionStart = newCursorPos;
    el.selectionEnd = newCursorPos;
    onChange(newValue);
  }, [onChange, sanitizeBidiChars]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(sanitizeBidiChars(e.target.value));
  }, [onChange, sanitizeBidiChars]);

  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    const text = e.clipboardData?.getData("text/plain") || "";
    insertAtCursor(text);
  }, [insertAtCursor]);

  return (
    <div className={`rich-text-editor ${className || ""}`} style={{ minHeight: 200, flex: 1, height: "100%", border: "1px solid var(--color-border)", borderRadius: 6, padding: 12, outline: "none", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => insertAtCursor("**{selection}**", true)} title="Gras">
          <b>B</b>
        </button>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => insertAtCursor("*{selection}*", true)} title="Italique">
          <i>I</i>
        </button>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => {
          const url = window.prompt("Entrez l'URL du lien :");
          if (url) insertAtCursor(`[{selection}](${url})`, true);
        }} title="Lien">
          🔗
        </button>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => insertAtCursor("- {selection}\n", true)} title="Liste à puces">
          • Listes
        </button>
        <button type="button" className="btn btn-sm btn-outline" onClick={() => insertAtCursor("1. {selection}\n", true)} title="Liste numérotée">
          1. Listes
        </button>
      </div>
      <textarea
        id="rich-text-editor"
        dir="ltr"
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onPaste={handlePaste}
        style={{
          flex: 1,
          minHeight: 0,
          direction: "ltr",
          textAlign: "left",
          fontFamily: "inherit",
          fontSize: "0.95rem",
          lineHeight: "1.6",
          whiteSpace: "pre-wrap",
          overflowY: "auto",
          resize: "vertical",
        }}
      />
    </div>
  );
}

export default RichTextEditor;
