# When may a desktop update be downloaded?

Status: ruled by the lead on 2026-12-01; the web's copy is not yet changed.

`desktop.onto` (packages/client-runtime/src/ontology) says `StartDownload` is valid
only while `DesktopUpdate.status` is `available`:

```onto
available -> downloading by StartDownload
```

That is what the desktop main process does: `DesktopUpdates.vibe` asks
`decideStartDownload` before calling the updater, and refuses in every other state.

The web renderer decides on its own in
`apps/web/src/components/desktopUpdate.logic.ts`
(`resolveDesktopUpdateButtonAction`): it also offers "download" when the status is
`error`, `errorContext` is `"download"` and `availableVersion` is set. In that state
the button is shown enabled, and the desktop refuses the request.

Ruling: the desktop is right. A failed download moves the update back to
`available` when a version is known (`downloading -> available by FailDownload when
"a version is known"`), with `errorContext: "download"`. The web's extra case arises
only when the updater then reports an unrelated error (`ReportUpdaterError` keeps
`errorContext`): the update is in `error`, and the path back is `CheckForUpdate`,
not a download.

Who changes what: the web lane owns `desktopUpdate.logic.ts`. It should replace the
hand-written rule with `decideStartDownload(state, {})` from
`@t3tools/client-runtime/ontology/desktop`, so the button and the main process ask the
same decider. If an older desktop build can still report `error` after a failed
download, that is a lifecycle question for `desktop.onto` (add
`error -> downloading by StartDownload when "the last download failed"`), not a
second rule in the web.
