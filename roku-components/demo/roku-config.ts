// Roku Dev Studio Showcase TS — RSG 2.0 build configuration. The BrightScript showcase files beside this
// file (manifest, source/, components/, images/, data/) become rk's pkg/ input in a temp dir
// (scripts/build-demo-ts.mjs); src/ adds the TypeScript anchor node the scene hosts. See ../README.md.
import { getBuildType, RokuConfig } from "@roku-sdk/rsg-ts/roku-config";

const buildType = getBuildType();

const configuration: RokuConfig = {
    app: {
        entryPoint: "src/index.ts",
        images: {
            convertToWebp: false,
            generateHd: false
        },
        logger: {
            baseLogLevel: "INFO",
            currentLogLevel: "INFO"
        },
        manifestEntries: {
            title: buildType === "production" ? "Roku Dev Studio Showcase TS" : "Roku Dev Studio Showcase TS",
            major_version: 1,
            minor_version: 1,
            build_version: 0,
            ui_resolutions: "fhd",
            mm_icon_focus_hd: "pkg:/images/channel_icon_hd.png",
            mm_icon_focus_sd: "pkg:/images/channel_icon_hd.png",
            mm_icon_focus_fhd: "pkg:/images/channel_icon_fhd.png",
            splash_screen_hd: "pkg:/images/splash_hd.png",
            splash_screen_fhd: "pkg:/images/splash.png",
            splash_color: "#0a0a12",
            splash_min_time: 1,
            run_as_process: 1,
            rsg_version: "2.0"
        }
    }
};

export default configuration;
