// 数字模板：由 scripts/gen-templates.py 用固定字体渲染成 16×24 位图。
// 与 experiments/jianpu-omr/local.py 的 normalize/模板匹配保持同一套处理。
import data from "./templates.json";

export interface DigitTemplate {
  readonly digit: number;
  readonly font: string;
  readonly values: readonly number[];
}

export const TEMPLATE_W = 16;
export const TEMPLATE_H = 24;

const templates: readonly DigitTemplate[] = data.templates as DigitTemplate[];

export function digitTemplates(): readonly DigitTemplate[] {
  return templates;
}

export function templateFonts(): readonly string[] {
  return data.fonts;
}
