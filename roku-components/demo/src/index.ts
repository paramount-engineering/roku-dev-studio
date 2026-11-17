// Roku Dev Studio Showcase TS — entry point of the TypeScript (RSG 2.0) side. The BrightScript
// showcase beside src/ hosts one anchor node, <ShowcaseShelf>, registered here.
import { enableExceptionTagging, main, registerAnchorNode } from "@roku-sdk/rsg-ts";

import ShowcaseShelf from "./components/showcase-shelf";

main(() => {
    enableExceptionTagging();
    console.log("Registering ShowcaseShelf TypeScript component");
    registerAnchorNode(ShowcaseShelf);
});
