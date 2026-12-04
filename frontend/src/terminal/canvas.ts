export interface Cell {
  readonly char: string;
  readonly style: string;
}

const BLANK: Cell = { char: " ", style: "" };
const RESET = "\u001b[0m";

export class Canvas {
  private readonly rows: Cell[][];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    // fill() instead of Array.from with a callback: a new canvas comes with every page and every live frame.
    this.rows = Array.from({ length: height }, () => new Array<Cell>(width).fill(BLANK));
  }

  write(x: number, y: number, text: string, style = ""): void {
    const row = this.rows[y];
    if (!row) {
      return;
    }
    // Iterates the string itself: spreading it into an array cost one copy per write, thousands per page.
    let column = x;
    for (const char of text) {
      if (column >= 0 && column < this.width) {
        row[column] = { char, style };
      }
      column += 1;
    }
  }

  plain(): string[] {
    return this.rows.map((row) => row.map((cell) => cell.char).join("").trimEnd());
  }

  colored(): string[] {
    return this.rows.map((row) => paint(withoutTrailingBlanks(row)));
  }
}

function withoutTrailingBlanks(row: readonly Cell[]): readonly Cell[] {
  let end = row.length;
  while (end > 0 && row[end - 1].char === " " && row[end - 1].style === "") {
    end -= 1;
  }
  return row.slice(0, end);
}

function paint(row: readonly Cell[]): string {
  let text = "";
  let current = "";
  for (const cell of row) {
    if (cell.style !== current) {
      text += cell.style === "" ? RESET : `${RESET}\u001b[${cell.style}m`;
      current = cell.style;
    }
    text += cell.char;
  }
  return current === "" ? text : text + RESET;
}
