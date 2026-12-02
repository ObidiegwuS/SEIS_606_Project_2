
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Load the actual JavaScript from our GuessMoji app.
const html = fs.readFileSync(
  path.join(__dirname, "..", "index.html"),
  "utf8"
);

const script = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
assert.ok(script, "Game JavaScript must exist in index.html");

// Simulate the HTML elements needed by the game.
function startGame() {
  const ids = [
    "emoji", "question", "answer", "feedback",
    "hint", "progress", "score", "submitBtn",
    "nextBtn", "hintBtn", "moviesBtn",
    "countriesBtn", "answerForm"
  ];

  const elements = {};

  for (const id of ids) {
    elements[id] = {
      value: "",
      textContent: "",
      disabled: false,
      hidden: false,
      style: {},
      handlers: {},
      focus() {},
      classList: { toggle() {} },
      addEventListener(event, handler) {
        this.handlers[event] = handler;
      }
    };
  }

  const context = vm.createContext({
    document: {
      getElementById(id) {
        if (!elements[id]) {
          throw new Error(`Missing element: ${id}`);
        }
        return elements[id];
      }
    }
  });

  vm.runInContext(script[1], context);

  return {
    elements,
    normalize(text) {
      return vm.runInContext(
        `normalize(${JSON.stringify(text)})`,
        context
      );
    },
    submit() {
      elements.answerForm.handlers.submit({
        preventDefault() {}
      });
    }
  };
}

// UNIT TEST: Answer normalization
test("Unit: handles capitalization, spaces, and punctuation", () => {
  const game = startGame();

  assert.equal(game.normalize("  LION KING  "), "lion king");
  assert.equal(game.normalize("Spider-Man!"), "spiderman");
});

// ACCEPTANCE TEST: Scoring rules
test("Acceptance: correct answer earns 10 points only once", () => {
  const game = startGame();

  // Incorrect answer must not award points.
  game.elements.answer.value = "Wrong Movie";
  game.submit();
  assert.equal(game.elements.score.textContent, "Score: 0");

  // Correct answer must award exactly 10 points.
  game.elements.answer.value = "  LION KING  ";
  game.submit();
  assert.equal(game.elements.score.textContent, "Score: 10");

  // Repeated submission must not award extra points.
  game.submit();
  assert.equal(game.elements.score.textContent, "Score: 10");
});
