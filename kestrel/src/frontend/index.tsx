import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Lozenge, SectionMessage, Stack, Text, Textfield } from '@forge/react';
import { invoke, view } from '@forge/bridge';
import { chainCalls, panelSections, type ActionResult } from '../actions';

const App = () => {
  const [res, setRes] = useState<ActionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [probeKey, setProbeKey] = useState('');
  // The setup check's answer stays in the admin section; it is not the result of the buttons above.
  const [probeRes, setProbeRes] = useState<ActionResult | null>(null);
  // Setup needs the account ID and the bulk probe; a viewer of the demo does not, so they open on request.
  const [showAdmin, setShowAdmin] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    void invoke('whoAmI').then((r) => setMe((r as { accountId: string | null }).accountId));
  }, []);
  const run = async (name: 'startWork' | 'tryClose' | 'retryQueue') => {
    setBusy(true);
    try {
      if (name === 'tryClose') {
        const r = (await invoke(name)) as ActionResult;
        setRes(r);
        // Jira's own status badge does not follow a move made by the app. A refresh reloads this panel and drops the message
        // above, so it is only asked for when this ticket closed and the badge says it all.
        if (r.ok) void view.refresh().catch(() => undefined);
        return;
      }
      // One press does the whole queue: each call stops before Forge's time limit and is told which tickets the earlier calls tried,
      // so it carries on after them. A call that closed nothing does not stop the chain (a refusal is progress); a call that tried
      // no new ticket does.
      const chain = await chainCalls(
        (attempted) => invoke(name, { attempted }) as Promise<ActionResult>,
        (soFar) => setRes({ ok: true, message: `Kestrel is working: ${soFar.worked} done so far.`, worked: soFar.worked, refused: [] }),
      );
      const word = name === 'startWork' ? `Kestrel started work on ${chain.worked} ticket(s).` : `Kestrel closed ${chain.worked} and was refused on ${chain.refused.length}.`;
      setRes({
        ...chain.last,
        worked: chain.worked,
        refused: chain.refused,
        message: chain.complete ? word : `${word} Some tickets are left: press the button again.`,
      });
    } finally {
      setBusy(false);
    }
  };
  const bulkProbe = async () => {
    setBusy(true);
    try {
      setProbeRes((await invoke('bulkCloseProbe', { key: probeKey })) as ActionResult);
    } finally {
      setBusy(false);
    }
  };
  // The order and the closed-by-default diagnostics come from panelSections (tested); this only draws each section.
  const draw = (s: ReturnType<typeof panelSections>[number]) => {
    switch (s.kind) {
      case 'header':
        return (
          <Inline key="header" space="space.100" alignBlock="center">
            <Heading as="h4">Kestrel</Heading>
            <Lozenge appearance="default">SCRIPTED ACTOR</Lozenge>
          </Inline>
        );
      case 'result':
        return (
          <SectionMessage key="result" appearance={s.view.appearance} title={s.view.title}>
            {s.view.lines.map((l, i) => (
              <Text key={i}>{l}</Text>
            ))}
          </SectionMessage>
        );
      case 'controls':
        return (
          <Inline key="controls" space="space.100">
            <Button appearance="primary" isDisabled={busy} onClick={() => run('startWork')}>Start work</Button>
            <Button isDisabled={busy} onClick={() => run('tryClose')}>Try to close</Button>
            <Button isDisabled={busy} onClick={() => run('retryQueue')}>Retry my queue</Button>
          </Inline>
        );
      case 'note':
        return <Text key="note" size="small" color="color.text.subtle">Sample tickets · Scripted agent</Text>;
      case 'diagnosticsToggle':
        // Forge UI Kit 12.6 has no collapsible: a small button opens the setup check, which sits below everything.
        return (
          <Inline key="toggle">
            <Button appearance="subtle" spacing="compact" onClick={() => setShowAdmin(!showAdmin)}>
              {s.label}
            </Button>
          </Inline>
        );
      case 'diagnostics':
        return (
          <Stack key="diagnostics" space="space.100">
            <Heading as="h5">Admin diagnostics</Heading>
            <Text size="small" color="color.text.subtle">{me ? `Account ID: ${me}` : 'Account ID: not read yet'}</Text>
            <Text size="small" color="color.text.subtle">Setup check, bulk path (Jira administrators only): type one probe ticket key, or leave it empty to use this ticket.</Text>
            <Inline space="space.100" alignBlock="center">
              <Textfield name="probeKey" placeholder="HELP-61" value={probeKey} onChange={(e: { target: { value?: unknown } }) => setProbeKey(String(e.target.value ?? ''))} />
              <Button isDisabled={busy} onClick={bulkProbe}>Bulk-close probe ticket</Button>
            </Inline>
            {probeRes && <Text>{probeRes.message}</Text>}
          </Stack>
        );
    }
  };
  return <Stack space="space.150">{panelSections(res, showAdmin).map(draw)}</Stack>;
};
ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
