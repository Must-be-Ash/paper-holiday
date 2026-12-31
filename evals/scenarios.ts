// The grading scenarios: real people in real moments (SPEC §0 and Phase 8).
// Each is a list of steps the runner plays against the sandboxed agent.
export type PinSpec = { piece: RegExp; part?: RegExp; note: string; background?: boolean };
export type Step =
  | { say: string }
  | { photos: string[]; say: string; cut?: boolean }
  | { pins: PinSpec[] }
  | { export: "png" | "pdf" }
  | { event: string; args?: unknown };

export type Scenario = { id: string; who: string; steps: Step[]; asked: string; photo?: boolean };

export const SCENARIOS: Scenario[] = [
  {
    id: "dana", who: "Dana, 34, phone, Sunday night: her two kids and the beagle at a snowy cabin.",
    asked: "a snowy cabin at night with two kids sledding down a hill and a beagle chasing them",
    steps: [
      { say: "A snowy cabin at night with my two kids sledding down a hill and our beagle chasing them" },
      { pins: [
        { piece: /child|kid|sled/i, part: /head|face/i, note: "he has glasses" },
        { piece: /beagle|dog/i, part: /ear/i, note: "ears are floppier than that, long beagle ears hanging down" },
        { piece: /./, note: "more stars", background: true },
      ] },
      { export: "png" },
    ],
  },
  {
    id: "omar", who: "Omar, 51, laptop: one card for 60 clients to print.",
    asked: "a Hanukkah card: a menorah in front of a Chicago skyline at night, and a stocky folk-art reindeer",
    steps: [
      { say: "A Hanukkah card for my clients: a menorah in front of a skyline that looks like Chicago at night, and a stockier, folk-art reindeer" },
      { pins: [{ piece: /reindeer/i, part: /antler/i, note: "fewer points" }] },
      { event: "edit", args: { ops: [{ op: "setCardText", text: "Wishing you light and good things in the year ahead. From all of us at the studio." }] } },
      { export: "pdf" },
    ],
  },
  {
    id: "single-parent", who: "Priya, 41, a single parent: her and her grey tabby by the fire.",
    asked: "a woman with curly red hair and round glasses and her grey tabby cat by a fireplace with stockings",
    steps: [{ say: "Me (curly red hair, round glasses, green sweater) and my grey tabby cat curled up by a fireplace with two stockings hanging" }],
  },
  {
    id: "big-family", who: "Grandma June, 70, tablet: the whole family, eight of them, at the big house.",
    asked: "grandparents, two parents, three kids and a dog in front of a big house with a wreath",
    steps: [{ say: "Our whole family in front of the big house: grandma and grandpa, mum and dad, three kids (one baby) and the dog. Put a wreath on the door." }],
  },
  {
    id: "client-minimal", who: "Sam, architect: a quiet card for the firm's clients.",
    asked: "a minimal, elegant card: one paper pine tree and a gold star with lots of empty space",
    steps: [
      { say: "A minimal, elegant card for my architecture firm's clients: a single paper pine tree and a small gold star, lots of empty cream space, nothing else" },
      { event: "card.suggest", args: { tone: "clients" } },
    ],
  },
  {
    id: "diwali", who: "Anika, 28: a Diwali card for her parents.",
    asked: "a Diwali card with diyas, a rangoli pattern and hanging lanterns at dusk",
    steps: [{ say: "A Diwali card for my parents: a row of lit diyas, a rangoli pattern, and paper lanterns hanging above, at dusk" }],
  },
  {
    id: "our-street", who: "Leo, 37: 'make it look like our street'.",
    asked: "a row of brownstone houses with stoops, snow, string lights and a lamppost",
    steps: [{ say: "Make it look like our street: a row of brownstone houses with front stoops, snow on the steps, string lights on the railings and an old lamppost" }],
  },
  {
    id: "six-pins", who: "Stress: six pins at once on a template.",
    asked: "the village template with six fixes",
    steps: [
      { event: "project.startOver", args: { template: "snowy-village" } },
      { pins: [
        { piece: /snowman/i, part: /hat/i, note: "a red bobble hat instead" },
        { piece: /cardinal/i, note: "make it a blue jay" },
        { piece: /cottage/i, part: /door/i, note: "a red door" },
        { piece: /cottage/i, part: /window/i, note: "warm orange light in the windows" },
        { piece: /pine/i, note: "add a few red baubles" },
        { piece: /./, note: "a pink sunset sky", background: true },
      ] },
    ],
  },
  {
    id: "photo", who: "The owner, from a selfie.",
    asked: "a paper doll of a man with messy dark hair, a short beard, a septum ring and a black t-shirt, in a snowy cabin card",
    photo: true,
    steps: [
      { photos: ["local/photos/owner-1.jpg"], say: "Put me in it", cut: true },
    ],
  },
  {
    id: "lunar-new-year", who: "Mei, 45: a Lunar New Year card.",
    asked: "a Lunar New Year card with red lanterns, a paper dragon and plum blossoms",
    steps: [{ say: "A Lunar New Year card: red paper lanterns, a long paper dragon, and plum blossom branches" }],
  },
];
