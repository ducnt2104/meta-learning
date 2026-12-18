import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text?: string | null;
  className?: string;
  block?: boolean;
}

interface Token {
  type: 'text' | 'inline' | 'display';
  value: string;
}

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  // Matches $$...$$, \[...\], \(...\), or $...$ (avoiding currency like "$5 và $10" via non-space guard)
  const regex = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ type: 'display', value: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ type: 'display', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'inline', value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'inline', value: match[4] });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}

function renderBoldAndBreaks(text: string, keyPrefix: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, li) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <React.Fragment key={`${keyPrefix}-${li}`}>
        {parts.map((part, pi) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={`${keyPrefix}-${li}-${pi}`} className="font-semibold text-zinc-900 dark:text-zinc-50">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
              <code
                key={`${keyPrefix}-${li}-${pi}`}
                className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.9em] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={`${keyPrefix}-${li}-${pi}`}>{part}</React.Fragment>;
        })}
        {li < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export function MathText({ text, className = '', block = false }: MathTextProps) {
  const tokens = useMemo(() => tokenizeMath(text ?? ''), [text]);

  if (!text) return null;

  const Tag = block ? 'div' : 'span';

  return (
    <Tag className={`break-words ${className}`}>
      {tokens.map((tok, i) => {
        if (tok.type === 'text') {
          return <React.Fragment key={i}>{renderBoldAndBreaks(tok.value, `t-${i}`)}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(tok.value.trim(), {
            displayMode: tok.type === 'display',
            throwOnError: false,
            strict: false,
            trust: false,
          });
          if (tok.type === 'display') {
            return (
              <span
                key={i}
                className="katex-display block overflow-x-auto"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
        } catch {
          return (
            <code key={i} className="rounded bg-amber-50 px-1 font-mono text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              {tok.value}
            </code>
          );
        }
      })}
    </Tag>
  );
}
