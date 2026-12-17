// English edition of the LinkModel sample. The Chinese text moves to copy.zh, so
// Chinese drafts and exports from an English-interface sample still read correctly.
const company = {
  audience: 'Developers who need access to many kinds of AI models; the site also has an entry point for creators. The primary customer group is still to be confirmed with the team.',
  value: 'One entry point to many AI models, linking model choice, trial and API calls. Based on the company’s own public description.',
  goal: 'Help new developers make their first successful call (research hypothesis, to be confirmed with the team).',
  journey: 'Understand the value → choose a model → read the first-call guide → get an API key → create a task → check status → get the result',
  ownGoal: 'Open a conversation about a small design collaboration around the first-use experience.',
  notes: '2026-10-29: added a walkthrough of public desktop pages at a 1440 × 1000 viewport, on top of the earlier text research. Sign-up, sign-in, payment, real generation and the dashboard were not tested. The visual studies are a sample prepared with Mira for Lina’s review; concept images are illustrations.',
};

const sources = {
  E1: { title: 'Website · Developers', locator: 'Developers section · how results and costs are described', excerpt: 'Earlier reading notes: the site describes the result URL and cost as part of the response, with the line “No second round trip.” The full context needs a fresh check.', limitation: 'Text reading from 2026-10-28; no screenshot archived. The line may refer only to cost lookups, so it can’t support a claim that a feature is misrepresented.', method: 'Earlier reading of public text' },
  E2: { title: 'Docs · First API Call', locator: '3. Create a task → 4. Poll the task', excerpt: 'The create-task example first returns a task ID and a processing status; the task is then polled to get the completed status and result URL.', limitation: 'Public docs re-read on 2026-10-29; not verified with a real API request. Source checking is still up to the user.', method: 'Reading of public docs' },
  E3: { title: 'Docs · Uncertain submission and saving results', locator: '3. Create a task (timeout note); 4. Poll the task (result link)', excerpt: 'The docs warn that retrying after a submission timeout can create extra tasks and charges, and that the result URL is a signed, expiring link rather than a permanent identifier.', limitation: 'Public docs re-read on 2026-10-29; whether the dashboard already shows matching guidance is unknown.', method: 'Reading of public docs' },
  E4: { excerpt: 'The announcement bar, the API Key button in the navigation, a campaign headline over a background image and the hero trial button are all visible at once. Both the navigation and hero buttons use the lime accent.', method: 'Real browser screenshot · desktop viewport' },
  E5: { excerpt: 'Models appear as cards with large background images; the title sits bottom-left, and type tags and price units use smaller text. Cards at the left and right edges are cut off.', method: 'Real browser screenshot · page section' },
};

const preserve = {
  visual: 'Keep the black and lime brand identity, the range of models, the trial entry and model updates; adjust their priority and presentation.',
  other: 'Keep the existing model catalog, trial entry and getting-started docs; focus first on how they connect.',
};

const sourceFields = ['title', 'locator', 'excerpt', 'limitation', 'method'];
const insightKeys = ['title', 'observation', 'inference', 'alternative', 'preserve', 'scope', 'dependencies', 'validation'];

export function englishSample(p) {
  p.sampleLanguage = 'en';
  p.focus = 'Form expert-led design recommendations from product, interaction and visual perspectives';
  p.company = { ...company };
  for (const source of p.sources) {
    const zh = Object.fromEntries(sourceFields.map(key => [key, source[key]]));
    Object.assign(source, sources[source.id], source.copy?.en);
    source.copy = { ...source.copy, zh };
  }
  for (const o of p.opportunities) {
    const en = { ...o.copy.en, preserve: o.discipline === 'visual' ? preserve.visual : preserve.other };
    const zh = Object.fromEntries(insightKeys.map(key => [key, o[key]]));
    for (const key of insightKeys) o[key] = en[key];
    o.copy = { ...o.copy, en, zh };
  }
  return p;
}
