import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { AUDIO_FILES } from "../../src/audio/sound-files";
test("the shipped folder holds exactly the sounds that the game plays", async () => {
  expect((await readdir("public/audio")).sort()).toEqual(
    [...AUDIO_FILES].sort(),
  );
});
