# Privacy policy: Earned Autonomy for Jira and Kestrel (scripted actor)

Last updated: December 10, 2026. This covers the two Forge apps in this repository, shared by installation link for the Atlassian Codegeist 2026 hackathon. They are not on the Atlassian Marketplace.

**Where data lives.** Both apps run on Atlassian Forge with no remote servers, no outbound network calls and no third-party services. Your ticket data stays on your Atlassian site. One exception: Forge diagnostic logs include ticket keys and the closing account's ID, and the developer can see those logs while your site allows the developer to access app logs.

**What Earned Autonomy stores** (in Forge app storage on your site): Atlassian account IDs of the agents and reviewers you list, ticket keys and their request type, the close decisions it makes and the review, grant and reopen events behind them, your settings, and an audit log. It stores no email addresses and no ticket text; the only names it keeps are the agent names and version labels an admin types on the roster.

**What Kestrel stores:** nothing. It is a scripted demo actor that moves tickets under its own app account.

**Demo data.** "Load demo data" creates a sample project, a sample customer and sample tickets labelled SAMPLE on your site. You can delete them.

**Removal.** After uninstall, Atlassian handles the app's storage under its Forge data retention rules. Take the "Earned Autonomy close gate" validator off your workflow transitions first.

**Contact:** open an issue at https://github.com/Lucumax/earned-autonomy-jira/issues.
