import { useMemo } from 'react';

const FG_STANDARD = {
  30: '#475569', // black (readable on dark bg)
  31: '#f87171', // red
  32: '#4ade80', // green
  33: '#facc15', // yellow
  34: '#60a5fa', // blue
  35: '#e879f9', // magenta
  36: '#22d3ee', // cyan
  37: '#e2e8f0', // white
};

const FG_BRIGHT = {
  30: '#64748b',
  31: '#fca5a5',
  32: '#86efac',
  33: '#fde047',
  34: '#93c5fd',
  35: '#f0abfc',
  36: '#67e8f9',
  37: '#ffffff',
  90: '#64748b',
  91: '#fca5a5',
  92: '#86efac',
  93: '#fde047',
  94: '#93c5fd',
  95: '#f0abfc',
  96: '#67e8f9',
  97: '#ffffff',
};

const BG_STANDARD = {
  40: '#0f172a',
  41: '#991b1b',
  42: '#166534',
  43: '#854d0e',
  44: '#1e40af',
  45: '#86198f',
  46: '#155e75',
  47: '#cbd5e1',
  100: '#334155',
  101: '#dc2626',
  102: '#16a34a',
  103: '#ca8a04',
  104: '#2563eb',
  105: '#c026d3',
  106: '#0891b2',
  107: '#f8fafc',
};

function xterm256ToHex(n) {
  if (n < 0 || n > 255) return null;
  const basic = [
    '#0f172a', '#ef4444', '#22c55e', '#eab308', '#3b82f6', '#d946ef', '#06b6d4', '#e2e8f0',
    '#64748b', '#fca5a5', '#86efac', '#fde047', '#93c5fd', '#f0abfc', '#67e8f9', '#ffffff',
  ];
  if (n < 16) return basic[n];
  if (n < 232) {
    const idx = n - 16;
    const r = Math.floor(idx / 36);
    const g = Math.floor((idx % 36) / 6);
    const b = idx % 6;
    const toVal = (c) => (c === 0 ? 0 : 55 + c * 40);
    return `rgb(${toVal(r)}, ${toVal(g)}, ${toVal(b)})`;
  }
  const gray = 8 + (n - 232) * 10;
  return `rgb(${gray}, ${gray}, ${gray})`;
}

// Match OSC, charset designations, CSI sequences, or single ESC codes
const ANSI_TOKEN_RE =
  // eslint-disable-next-line no-control-regex
  /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[([0-9;?]*)([ -/]*[@-~])|\x1b[()#][0-9A-Za-z]|\x1b[@-Z\\-_]/g;

function normalizeControlChars(raw) {
  if (!raw) return '';
  // Normalize CRLF -> LF, then resolve standalone CR line-overwrites and backspace
  const lf = raw.replace(/\r\n/g, '\n');
  const lines = lf.split('\n');
  const normalized = lines.map((line) => {
    if (!line.includes('\r') && !line.includes('\b')) return line;
    // Handle carriage returns by keeping last segment unless empty
    const parts = line.split('\r');
    let cur = '';
    for (const part of parts) {
      if (part.length >= cur.length) {
        cur = part;
      } else if (part.length > 0) {
        cur = part + cur.slice(part.length);
      }
    }
    if (!cur.includes('\b')) return cur;
    const out = [];
    for (const ch of cur) {
      if (ch === '\b') out.pop();
      else out.push(ch);
    }
    return out.join('');
  });
  return normalized.join('\n');
}

function parseAnsiSegments(rawText) {
  const text = normalizeControlChars(rawText);
  const segments = [];
  let state = {
    fg: null,
    bg: null,
    bold: false,
    dim: false,
    italic: false,
    underline: false,
    inverse: false,
  };

  let lastIndex = 0;
  ANSI_TOKEN_RE.lastIndex = 0;
  let match;

  const pushText = (chunk) => {
    if (!chunk) return;
    segments.push({ text: chunk, style: { ...state } });
  };

  while ((match = ANSI_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushText(text.slice(lastIndex, match.index));
    }
    lastIndex = ANSI_TOKEN_RE.lastIndex;

    const paramsStr = match[1];
    const finalChar = match[2];

    // Only apply SGR ('m') sequences; other CSI/OSC/ESC sequences are stripped cleanly
    if (finalChar !== 'm') continue;

    const codes = (paramsStr || '0')
      .split(';')
      .map((s) => (s === '' ? 0 : Number.parseInt(s, 10)))
      .filter((n) => !Number.isNaN(n));

    for (let i = 0; i < codes.length; i += 1) {
      const code = codes[i];
      if (code === 0) {
        state = {
          fg: null,
          bg: null,
          bold: false,
          dim: false,
          italic: false,
          underline: false,
          inverse: false,
        };
      } else if (code === 1) {
        state.bold = true;
      } else if (code === 2) {
        state.dim = true;
      } else if (code === 3) {
        state.italic = true;
      } else if (code === 4) {
        state.underline = true;
      } else if (code === 7) {
        state.inverse = true;
      } else if (code === 22) {
        state.bold = false;
        state.dim = false;
      } else if (code === 23) {
        state.italic = false;
      } else if (code === 24) {
        state.underline = false;
      } else if (code === 27) {
        state.inverse = false;
      } else if (code >= 30 && code <= 37) {
        state.fg = state.bold ? FG_BRIGHT[code] : FG_STANDARD[code];
      } else if (code >= 90 && code <= 97) {
        state.fg = FG_BRIGHT[code];
      } else if (code === 39) {
        state.fg = null;
      } else if (code >= 40 && code <= 47) {
        state.bg = BG_STANDARD[code];
      } else if (code >= 100 && code <= 107) {
        state.bg = BG_STANDARD[code];
      } else if (code === 49) {
        state.bg = null;
      } else if (code === 38 || code === 48) {
        const isFg = code === 38;
        const mode = codes[i + 1];
        if (mode === 5 && i + 2 < codes.length) {
          const color = xterm256ToHex(codes[i + 2]);
          if (color) {
            if (isFg) state.fg = color;
            else state.bg = color;
          }
          i += 2;
        } else if (mode === 2 && i + 4 < codes.length) {
          const color = `rgb(${codes[i + 2]}, ${codes[i + 3]}, ${codes[i + 4]})`;
          if (isFg) state.fg = color;
          else state.bg = color;
          i += 4;
        }
      }
    }
  }

  if (lastIndex < text.length) {
    pushText(text.slice(lastIndex));
  }

  return segments;
}

export default function AnsiTerminalOutput({ text }) {
  const segments = useMemo(() => parseAnsiSegments(text), [text]);

  return (
    <>
      {segments.map((seg, idx) => {
        const { fg, bg, bold, dim, italic, underline, inverse } = seg.style;
        const color = inverse ? bg || '#020617' : fg || undefined;
        const backgroundColor = inverse ? fg || '#e2e8f0' : bg || undefined;
        const hasStyle = color || backgroundColor || bold || dim || italic || underline;

        if (!hasStyle) {
          return <span key={idx}>{seg.text}</span>;
        }

        return (
          <span
            key={idx}
            style={{
              color,
              backgroundColor,
              fontWeight: bold ? 700 : undefined,
              opacity: dim ? 0.65 : undefined,
              fontStyle: italic ? 'italic' : undefined,
              textDecoration: underline ? 'underline' : undefined,
            }}
          >
            {seg.text}
          </span>
        );
      })}
    </>
  );
}
