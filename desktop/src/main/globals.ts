// entrypoints/background.ts is written for the extension builder, which supplies
// defineBackground. Here it simply hands back the function, and index.ts runs it.
(globalThis as { defineBackground?: unknown }).defineBackground = (main: () => void) => main;
