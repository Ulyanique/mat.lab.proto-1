import { describe, expect, it } from "vitest";
import { EMPTY_SAVE_FAILURES, recordSaveResult, saveFailureLabels } from "../storageStatus";

describe("состояние сохранения", () => {
  it("независимо учитывает ошибки и успешные повторы разных разделов", () => {
    const initial = { ...EMPTY_SAVE_FAILURES };
    const first = recordSaveResult(initial, "document", false);
    const second = recordSaveResult(first, "library", false);
    const third = recordSaveResult(second, "document", true);
    expect(initial).toEqual(EMPTY_SAVE_FAILURES);
    expect(first).toEqual({ document: true, library: false, view: false });
    expect(saveFailureLabels(second)).toEqual(["текущий материал", "библиотека «Мои»"]);
    expect(third).toEqual({ document: false, library: true, view: false });
    expect(recordSaveResult(third, "view", false)).toEqual({ document: false, library: true, view: true });
    expect(recordSaveResult(initial, "view", true)).toBe(initial);
    expect(saveFailureLabels(recordSaveResult(third, "library", true))).toEqual([]);
  });
});
