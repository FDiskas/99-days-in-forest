const parameters = new URLSearchParams(location.search);
/** True only in the test build, on a page that was opened with ?test. */
export const isTestPage =
  import.meta.env.VITE_TEST === "1" && parameters.has("test");
/** Test pages can meet in one browser instead of over the internet. */
export const usesTabNetwork = isTestPage && parameters.get("net") === "tabs";
