import { DfButton } from "@/src/components/form/DfButton";
import { DraftTextInput } from "@/src/components/ui";
import { ExerciseFormSheet } from "@/src/containers/gym/ExerciseFormSheet";
import type { TaxonomyRow } from "@/src/db/queries/taxonomies";
import { useTaxonomyStore } from "@/src/stores/taxonomyStore";
import { DEFAULT_MUSCLE_GROUP, type ExerciseRow } from "@/src/types/gym";
import React from "react";
import { Text as RNText } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

/*
 * Il foglio vero passa da @gorhom/bottom-sheet e il barrel `kal` porta
 * PhotoField, cioè reanimated: sotto Jest non si montano (vedi
 * AlternativesSheet.test.tsx). Qui interessa solo quale gruppo muscolare il
 * modulo preseleziona e scrive.
 */
jest.mock("@/src/components/DfBottomSheet", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactLib = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return {
    DfBottomSheet: ReactLib.forwardRef(
      ({ children }: { children: React.ReactNode }, _ref: unknown) =>
        ReactLib.createElement(View, null, children),
    ),
  };
});

jest.mock("@/src/components/kal", () => ({
  EmptyState: () => null,
  PhotoField: () => null,
}));

jest.mock("@/src/components/form/DfButton", () => ({
  DfButton: () => null,
}));

jest.mock("@/src/utils/toast", () => ({
  showToast: { error: jest.fn(), success: jest.fn() },
}));

jest.mock("@/src/services/catalogSync", () => ({
  amendExerciseSubmission: jest.fn(async () => undefined),
  submitExerciseToCatalog: jest.fn(async () => undefined),
}));

const mockCreateExercise = jest.fn(async (_input: Record<string, unknown>) => "ex-new");
const mockUpdateExercise = jest.fn(
  async (_id: string, _input: Record<string, unknown>) => undefined,
);
jest.mock("@/src/db/queries/exercises", () => ({
  createExercise: (input: Record<string, unknown>) => mockCreateExercise(input),
  findExerciseByName: jest.fn(async () => null),
  updateExercise: (id: string, input: Record<string, unknown>) =>
    mockUpdateExercise(id, input),
}));

const riga = (slug: string, sort: number, deleted_at: string | null = null): TaxonomyRow => ({
  slug,
  label_it: slug,
  label_en: slug,
  sort,
  deleted_at,
});

/*
 * Un amministratore ha ritirato lo slug di default del seme: tutti lo
 * conoscono ancora, ma fra i vivi non c'è più.
 */
const tutti = [
  riga(DEFAULT_MUSCLE_GROUP, 0, "2026-09-01T00:00:00.000Z"),
  riga("dorso", 1),
  riga("gambe", 2),
];
const vivi = tutti.filter((r) => r.deleted_at === null);

const exercise: ExerciseRow = {
  id: "ex-1",
  name: "Squat bilanciere",
  name_norm: "squat bilanciere",
  muscle_group: "gambe",
  secondary_muscles: null,
  equipment: null,
  is_custom: 1,
  is_banned: 0,
  dislike_level: 0,
  notes: null,
  instructions: null,
  photo_uri: null,
  catalog_uid: null,
  usage_count: 0,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  deleted_at: null,
};

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

const testi = (renderer: ReactTestRenderer): string[] =>
  renderer.root
    .findAllByType(RNText)
    .map((nodo) => nodo.props.children)
    .filter((c): c is string => typeof c === "string");

const salva = async (renderer: ReactTestRenderer, nome: string) => {
  await act(async () => {
    renderer.root.findAllByType(DraftTextInput)[0]?.props.onChangeText(nome);
    await flush();
  });
  await act(async () => {
    renderer.root.findByType(DfButton).props.onPress();
    await flush();
  });
};

beforeEach(() => {
  mockCreateExercise.mockClear();
  mockUpdateExercise.mockClear();
  useTaxonomyStore.setState({
    muscleGroups: tutti,
    liveMuscleGroups: vivi,
    muscleLabel: (slug: string) => `gruppo:${slug}`,
  });
});

describe("ExerciseFormSheet, il gruppo muscolare preselezionato", () => {
  it("un esercizio nuovo cade su un gruppo ancora vivo se quello di default è stato ritirato", async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(<ExerciseFormSheet onSaved={jest.fn()} />);
      await flush();
    });

    expect(testi(renderer)).toContain("gruppo:dorso");
    expect(testi(renderer)).not.toContain(`gruppo:${DEFAULT_MUSCLE_GROUP}`);

    await salva(renderer, "Rematore");

    expect(mockCreateExercise).toHaveBeenCalledTimes(1);
    expect(mockCreateExercise.mock.calls[0]?.[0]).toMatchObject({
      muscleGroup: "dorso",
    });

    act(() => {
      renderer.unmount();
    });
  });

  it("correggendo un esercizio resta il suo gruppo, non quello di default", async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <ExerciseFormSheet onSaved={jest.fn()} editing={exercise} />,
      );
      await flush();
    });

    expect(testi(renderer)).toContain("gruppo:gambe");

    await salva(renderer, "Squat bilanciere");

    expect(mockUpdateExercise).toHaveBeenCalledTimes(1);
    expect(mockUpdateExercise.mock.calls[0]?.[0]).toBe("ex-1");
    expect(mockUpdateExercise.mock.calls[0]?.[1]).toMatchObject({
      muscleGroup: "gambe",
    });

    act(() => {
      renderer.unmount();
    });
  });
});
