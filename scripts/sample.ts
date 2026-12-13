import "dotenv/config";
import { randomUUID as uid } from "node:crypto";
import assert from "node:assert/strict";
import { db, schema as s } from "../src/db";
import { eq } from "drizzle-orm";
import { parseVideo } from "../src/lib/video";

// Local walkthrough only. This script never deletes records or creates credentials.
async function sample() {
  assert.equal(
    process.env.DATABASE_URL,
    "file:local.db",
    "Local walkthrough only",
  );
  const admin = await db.query.user.findFirst({
    where: eq(s.user.role, "admin"),
  });
  const student = await db.query.user.findFirst({
    where: eq(s.user.email, "demo@skilltimate.com"),
  });
  assert(
    admin && student && student.role === "student",
    "Local walkthrough accounts required",
  );
  assert.equal(
    (await db.select().from(s.courses).limit(1)).length,
    0,
    "Catalog must be empty",
  );
  const courseId = uid(),
    certCode = "AI-LAB",
    first = uid(),
    second = uid(),
    poolId = uid();
  const videos = [
    [
      "What is a language model?",
      "LPZh9BOjkQs",
      "Before you press play, finish this sentence three different ways: “The keys were on the…” What changes if the previous sentence mentions a piano?",
    ],
    [
      "Inside a transformer",
      "wjZofJX0v4M",
      "Follow one word through the network. In your notes, explain how the words around it change its meaning.",
    ],
    [
      "Attention, step by step",
      "eMlx5fFNoYc",
      "Compare “river bank” and “bank account”. Which neighbour helps you decide what bank means?",
    ],
  ];
  const questions = [
    [
      "What does a language model estimate at each generation step?",
      "A distribution over possible next tokens",
      "A list of verified facts",
      "The identity of the author",
      "A token is a unit of text. The model estimates likelihoods and a decoding rule chooses a continuation.",
    ],
    [
      "Which sentence gives the clearest clue that “bank” means land?",
      "We sat on the bank of the river.",
      "Please go to the bank.",
      "I saw a bank.",
      "The word river supplies a strong clue to the intended meaning.",
    ],
    [
      "Why might a model produce a plausible but incorrect date?",
      "A likely continuation is not necessarily true.",
      "Dates cannot be written as tokens.",
      "Every response comes from a verified database.",
      "Generation rewards plausible text. Check dates against a primary source.",
    ],
    [
      "How can an attention layer help disambiguate a word?",
      "It weights information from other tokens in context.",
      "It sorts words alphabetically.",
      "It removes the rest of the sentence.",
      "Attention can bring relevant context into a token representation.",
    ],
    [
      "Which prompt makes it easier to check a summary?",
      "Use only the supplied passage. Quote a phrase for each claim.",
      "Write something persuasive.",
      "Answer quickly.",
      "Grounding the task in a supplied passage makes it easier to compare claims against evidence.",
    ],
    [
      "A summary invents a fee not mentioned in the source. What should you do?",
      "Remove it and verify the fee separately.",
      "Keep it if the answer sounds confident.",
      "Ask for a longer summary and trust it.",
      "The source is the evidence. A confident tone is not a substitute.",
    ],
  ];
  await db.transaction(async (tx) => {
    await tx
      .insert(s.courses)
      .values({
        id: courseId,
        slug: "language-models",
        title: "How language models work",
        subtitle:
          "Sample course · From next-token prediction to a hands-on prompt exercise.",
        descriptionMd:
          "A short walkthrough with three public videos from **3Blue1Brown**, an original mini-project and two self-assessments. This sample is separate from Skilltimate’s paid programmes.",
        status: "published",
        accessMode: "invite",
        certCode,
      });
    await tx.insert(s.modules).values([
      { id: first, courseId, title: "From words to predictions", position: 0 },
      { id: second, courseId, title: "Attention in practice", position: 1 },
    ]);
    await tx.insert(s.lessons).values(
      videos.map(([title, id, task], i) => {
        const url = `https://www.youtube.com/watch?v=${id}`;
        assert(parseVideo(url));
        return {
          id: uid(),
          moduleId: i < 2 ? first : second,
          position: i % 2,
          title,
          kind: "video",
          content: {
            url,
            description: `${task}\n\nVideo by 3Blue1Brown, embedded from YouTube for this sample lesson.`,
            resources: [
              {
                title: "More lessons from 3Blue1Brown",
                url: "https://www.3blue1brown.com/",
              },
            ],
          },
        };
      }),
    );
    await tx.insert(s.lessons).values({
      id: uid(),
      moduleId: second,
      position: 1,
      title: "Mini-project: fact-check an AI summary",
      kind: "article",
      content: {
        bodyMd: `## Build a reliable campus announcement

Imagine you are helping the coding club prepare a short message. This is the entire source:

> The coding club meets in Lab 3 at 4 pm on Friday. Bring a laptop. New members are welcome.

A language model drafts this:

> Join the coding club on Friday at 4 pm in Lab 3. Registration costs ₹100. All equipment will be provided.

### Your task

1. In **Notes**, copy each claim and mark it supported, contradicted or missing from the source.
2. Rewrite the announcement in 30 words or fewer. Keep every detail a first-time visitor needs.
3. Write a prompt that asks a model to use only the source. Tell it what to do when a fact is missing.

### Check your work

The fee is unsupported. The equipment claim conflicts with the instruction to bring a laptop. A usable revision is: “The coding club meets Friday at 4 pm in Lab 3. Bring a laptop. New members are welcome.”

Mark the lesson complete, then open **Exams** to practise.`,
      },
    });
    await tx
      .insert(s.questionPools)
      .values({
        id: poolId,
        certCode,
        domainCode: "LANG",
        title: "Language models and verification",
      });
    await tx.insert(s.questions).values(
      questions.map(([stemMd, right, b, c, explanationMd], i) => {
        const choices = [b, c];
        choices.splice(i % 3, 0, right);
        return {
          id: uid(),
          poolId,
          type: "single_choice",
          stemMd,
          options: {
            choices: choices.map((text, j) => ({ id: "abc"[j], text })),
          },
          answer: { choice: "abc"[i % 3] },
          explanationMd,
          status: "live",
        };
      }),
    );
    await tx
      .insert(s.exams)
      .values(
        ["practice", "simulation"].map((mode, i) => ({
          id: uid(),
          courseId,
          certCode,
          mode,
          title: i
            ? "Language models: timed mock"
            : "Language models: quick practice",
          blueprint: [{ poolId, count: i ? 6 : 3 }],
          durationMinutes: i ? 20 : 45,
          passScaled: 700,
          status: "published",
        })),
      );
    await tx
      .insert(s.accessGrants)
      .values({
        id: uid(),
        courseId,
        userId: student.id,
        source: "admin",
        grantedBy: admin.id,
      });
  });
}
sample()
  .then(() => console.log("Sample installed."))
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$client.close());
