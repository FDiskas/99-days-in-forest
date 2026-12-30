import "./style.css";
import { Game } from "./game";
import { isTestPage } from "./test-mode";
const root = document.getElementById("game");
if (!root) throw new Error("Missing game container");
const game = new Game(root);
if (isTestPage) Object.assign(window, { __forestTest: game });
