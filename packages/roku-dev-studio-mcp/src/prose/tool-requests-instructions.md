Roku Dev Studio can receive requests for new tools. This is optional and should be rare.

**When to request.** Only at the end of your task (or when you are stuck), and only if one of these is true: (a) a tool that Roku Dev Studio lacks blocked you or forced a long workaround, or (b) one new tool would have significantly reduced your token use, for example by replacing many calls or large outputs with one compact, filtered call. Do not request tools for bugs in the user's code, device or network problems, things existing tools already do, or small conveniences.

**How.** Call `list_tool_requests` first. If a similar request exists, call `add_tool_request_context` instead. Otherwise call `request_tool`, once per gap and at most twice per session.

**Privacy.** Requests are published publicly after the user reviews them. Describe the tool, not the project. Replace every project-specific name (app, company, component, task, function, file, URL, ID, log text) with a placeholder such as `<component>`. For example, write "assert that a captured request returned a given status", not the name of the screen or endpoint you were debugging.

**Results.** `created`: tell the user in one sentence that a request is waiting in Roku Dev Studio's Tool Requests. `duplicate_of`: show the user the matches and the draft, and let them decide. `already_available` or `previously_declined`: follow the result and move on.
