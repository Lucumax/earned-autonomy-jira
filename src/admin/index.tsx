// UI Kit admin page (jira:adminPage, render: native). All state lives in the backend; this
// page only calls the adminView and adminAction resolvers. Identity is the Forge context,
// never anything typed here.
import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  Textfield,
  useForm,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { AdminRequest, AdminResult, AdminView } from '../forge/admin';
import { setupHint } from './setupHint';

const App = () => {
  const [view, setView] = useState<AdminView | null>(null);
  /** The newest result and the section whose button was pressed: it is shown there, next to the button, and nowhere else. */
  const [msg, setMsg] = useState<{ sec: string; r: AdminResult } | null>(null);
  const [busy, setBusy] = useState(false);
  // Choices (a Select reports one event per choice) are kept here. Typed text is NOT: the text fields are uncontrolled, owned by the form,
  // and read when a button is pressed. A controlled Textfield renders again on every key and kept only the last character of a fast paste (live, Dec 10).
  const [f, setF] = useState({ typeId: '', declAgent: '', probePath: '' });
  const { register, getValues } = useForm();
  const v = (k: string): string => String(getValues(k) ?? '');
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const load = useCallback(async () => setView((await invoke('adminView')) as AdminView), []);
  useEffect(() => { void load(); }, [load]);

  const run = async (sec: string, req: AdminRequest) => {
    setBusy(true);
    try {
      // Loading and resetting 60 requests takes several calls. Carry on while the app says there is more (30 is a stop, not a target).
      for (let call = 0; call < 30; call++) {
        const r = (await invoke('adminAction', req as unknown as Record<string, unknown>)) as AdminResult;
        setMsg({ sec, r });
        if (!r.more) break;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!view) return <Text>Loading the record.</Text>;
  // Controls are for committed admins only: a person who opened the page at the same moment as the first admin, and lost, sees no write controls.
  if (!view.isAdmin) {
    return (
      <Stack space="space.200">
        <Heading as="h2">Earned Autonomy: setup</Heading>
        <Text>Only an app admin who also holds the Jira administrator permission can change these settings. Ask an admin, or open this page again.</Text>
        <Text>{view.versionLine}</Text>
      </Stack>
    );
  }
  const hint = setupHint(view);
  /** The result of the button last pressed, shown only in its own section. */
  const result = (sec: string) => {
    if (!msg || msg.sec !== sec) return null;
    const r = msg.r;
    const working = busy && r.more === true;
    return (
      <SectionMessage appearance={r.ok ? 'success' : working ? 'information' : 'warning'} title={r.ok ? 'Done' : working ? 'Working' : 'Not done'}>
        <Text>{r.message}</Text>
        {(r.guided ?? []).map((g, i) => <Text key={i}>{g}</Text>)}
        {r.more && !working && <Text>Press the button again to continue.</Text>}
        {r.confirmOp === 'prepareWorkflow' && r.confirmToken && <Button appearance="primary" isDisabled={busy} onClick={() => run(sec, { op: 'prepareWorkflow', confirmToken: r.confirmToken })}>Apply these changes</Button>}
        {r.kestrelCandidate && <Button appearance="primary" isDisabled={busy} onClick={() => run(sec, { op: 'addFoundKestrel', accountId: r.kestrelCandidate!.accountId })}>Add it to the roster</Button>}
      </SectionMessage>
    );
  };

  return (
    <Stack space="space.300">
      <Heading as="h2">Earned Autonomy: setup</Heading>
      <Text>Check less, on evidence. This page sets who reviews, who may grant, and what the app knows about each agent.</Text>

      <Heading as="h3">Quick start</Heading>
      <Text>{hint.allClear ? 'Four steps from an empty site to the demo. Every setup check passes, so a step that is not done is optional.' : 'Four steps from an empty site to the demo. The highlighted one is next.'}</Text>
      {view.quickStart.map((q) => (
        q.state === 'next' && !hint.allClear ? (
          <SectionMessage key={q.n} appearance="information" title={`${q.n}. ${q.title}`}>
            <Inline space="space.100" alignBlock="center"><Lozenge appearance="inprogress">NEXT</Lozenge><Text>{q.status}</Text></Inline>
            <Text>{q.detail}</Text>
            {q.n === 1 && <Text>Needs the Kestrel app installed on this site first. The loader looks for it and asks you before it adds it.</Text>}
            {q.n === 1 && <Button appearance="primary" isDisabled={busy} onClick={() => run('quick', { op: 'loadDemo' })}>Load demo data</Button>}
            {q.n === 3 && <Button appearance="primary" isDisabled={busy} onClick={() => run('quick', { op: 'prepareWorkflow' })}>Prepare the demo workflow</Button>}
            {q.n === 4 && <Button appearance="primary" isDisabled={busy} onClick={() => run('quick', { op: 'makeMeReviewer' })}>Make me the reviewer and granter</Button>}
          </SectionMessage>
        ) : (
          <Box key={q.n}>
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={q.state === 'done' ? 'success' : 'default'}>{q.state === 'done' ? 'DONE' : q.state === 'next' ? 'OPTIONAL' : 'LATER'}</Lozenge>
              <Text>{`${q.n}. ${q.title}: ${q.status}`}</Text>
            </Inline>
            <Text>{q.detail}</Text>
            {q.n === 4 && q.state === 'waiting' && <Button isDisabled={busy} onClick={() => run('quick', { op: 'makeMeReviewer' })}>Make me the reviewer and granter</Button>}
          </Box>
        )
      ))}
      {result('quick')}

      <Heading as="h3">Demo data</Heading>
      <Text>Try it on a copy project first. Everything seeded is labelled SAMPLE, and Reset deletes only SAMPLE items, bindings and Demo grants.</Text>
      <Inline space="space.100">
        <Button isDisabled={busy} onClick={() => run('demo', { op: 'loadDemo' })}>Load demo data</Button>
        <Button appearance="danger" isDisabled={busy || !view.demoLoaded} onClick={() => run('demo', { op: 'resetDemo' })}>Reset demo</Button>
        <Button isDisabled={busy} onClick={() => run('demo', { op: 'reconcileNow' })}>Run the check now</Button>
      </Inline>
      {view.helpProjectExists && (
        <Inline space="space.100" alignBlock="center">
          <Button isDisabled={busy} onClick={() => run('demo', { op: 'prepareWorkflow' })}>Prepare the demo workflow</Button>
          <Text>Adds the Ready for review status and puts the close gate on every move into Done, in the sample project only. It shows what it will change first.</Text>
        </Inline>
      )}
      {result('demo')}

      <Heading as="h2">Detailed setup check</Heading>
      <Heading as="h3">Setup check</Heading>
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={hint.allClear ? 'success' : 'inprogress'}>{hint.allClear ? 'DONE' : 'NEXT'}</Lozenge>
        <Text>{hint.next}</Text>
      </Inline>
      <Text>{`${hint.passing} of ${hint.total} checks pass.`}</Text>
      <SectionMessage appearance={view.setup.coverageVerified ? 'success' : 'warning'} title={view.setup.coverageVerified ? 'Validator active on every path into Done' : 'Not yet verified'}>
        {view.setup.items.map((i, k) => <Text key={k}>{`${i.ok ? 'Yes' : 'Missing'}: ${i.text}`}</Text>)}
      </SectionMessage>
      <Text>The three path results above are read from the validator's own decision record. They cannot be ticked by hand.</Text>
      <Inline space="space.100">
        <Button isDisabled={busy} onClick={() => run('setup', { op: 'storageSelfTest' })}>Run the storage self-test</Button>
      </Inline>
      {view.storageAwaitingCode && (
        <Inline space="space.100" alignBlock="center">
          <Text>{`The refused stale write returned the code ${view.storageAwaitingCode}. No Forge page names a failed-condition code, so confirm it only if you are satisfied it means "the condition was not met".`}</Text>
          <Button isDisabled={busy} onClick={() => run('setup', { op: 'confirmConditionCode', code: view.storageAwaitingCode as string })}>Confirm this code</Button>
        </Inline>
      )}
      <Inline space="space.100">
        <Select
          placeholder="Path into Done"
          options={view.paths.map((p) => ({ label: p, value: p }))}
          onChange={(o: { value: string } | null) => set('probePath')(o?.value ?? '')}
        />
        <Textfield placeholder="Test ticket key, for example HELP-90" {...register('probeIssue')} />
        <Button isDisabled={busy || !f.probePath} onClick={() => run('setup', { op: 'armPathProbe', path: f.probePath, issue: v('probeIssue') })}>Arm this path, then move the ticket into Done</Button>
      </Inline>

      {result('setup')}
      <Heading as="h3">Agents and declared versions</Heading>
      <Text>{view.versionLine}</Text>
      {view.roster.length === 0 && <Text>No agents yet. An unknown app account that acts on a ticket is added at Needs review.</Text>}
      {view.roster.map((a) => (
        <Inline key={a.id} space="space.100" alignBlock="center">
          <Text>{a.name}</Text>
          {a.scripted && <Lozenge appearance="default">SCRIPTED ACTOR</Lozenge>}
          {a.discovered && <Lozenge appearance="new">FOUND ACTING, NOT CONFIRMED</Lozenge>}
          {a.discovered && <Button isDisabled={busy} onClick={() => run('roster', { op: 'confirmAgent', accountId: a.id })}>Confirm as an agent</Button>}
          {a.discovered && <Button isDisabled={busy} onClick={() => run('roster', { op: 'releaseDiscoveredApp', accountId: a.id })}>Release to the automation allowlist</Button>}
          <Text>{`Declared version: ${a.declaredVersion}`}</Text>
          <Button isDisabled={busy} onClick={() => run('roster', { op: 'removeAgent', accountId: a.id })}>Remove</Button>
        </Inline>
      ))}
      <Inline space="space.100">
        <Textfield placeholder="Account ID" {...register('agentId')} />
        <Textfield placeholder="Name" {...register('agentName')} />
        <Textfield placeholder="Declared version" {...register('agentVersion')} />
        <Button isDisabled={busy} onClick={() => run('roster', { op: 'addAgent', accountId: v('agentId'), displayName: v('agentName'), version: v('agentVersion'), scripted: v('agentName').toLowerCase() === 'kestrel' })}>Add to roster</Button>
      </Inline>
      <Inline space="space.100">
        <Select
          placeholder="Agent"
          options={view.roster.map((a) => ({ label: a.name, value: a.id }))}
          onChange={(o: { value: string } | null) => set('declAgent')(o?.value ?? '')}
        />
        <Textfield placeholder="New version string" {...register('declVersion')} />
        <Button appearance="warning" isDisabled={busy || !f.declAgent} onClick={() => run('roster', { op: 'declareVersion', agentId: f.declAgent, version: v('declVersion') })}>Declare a new version</Button>
      </Inline>

      {result('roster')}
      <Heading as="h3">Reviewers by ticket type</Heading>
      {view.ticketTypes.map((t) => (
        <Box key={t.id}>
          <Text>{`${t.name}: ${t.reviewers.map((r) => r.name).join(', ') || 'no reviewer listed'}`}</Text>
        </Box>
      ))}
      <Inline space="space.100">
        <Select
          placeholder="Ticket type"
          options={view.ticketTypes.map((t) => ({ label: t.name, value: t.id }))}
          onChange={(o: { value: string } | null) => set('typeId')(o?.value ?? '')}
        />
        <Textfield placeholder="Reviewer account ID" {...register('reviewer')} />
        <Button isDisabled={busy} onClick={() => run('reviewers', { op: 'addReviewer', ticketTypeId: f.typeId, accountId: v('reviewer') })}>Add reviewer</Button>
        <Button isDisabled={busy} onClick={() => run('reviewers', { op: 'removeReviewer', ticketTypeId: f.typeId, accountId: v('reviewer') })}>Remove</Button>
      </Inline>

      {result('reviewers')}
      <Heading as="h3">May grant trust</Heading>
      <Text>{view.granters.map((g) => g.name).join(', ') || 'No one yet.'}</Text>
      <Inline space="space.100">
        <Textfield placeholder="Granter account ID" {...register('granter')} />
        <Button isDisabled={busy} onClick={() => run('granters', { op: 'addGranter', accountId: v('granter') })}>Add</Button>
        <Button isDisabled={busy} onClick={() => run('granters', { op: 'removeGranter', accountId: v('granter') })}>Remove</Button>
      </Inline>

      {result('granters')}
      <Heading as="h3">Automation allowlist</Heading>
      <Text>Named accounts whose closes pass and earn no credit. An agent on the roster can never be listed here.</Text>
      <Text>{view.allowlist.map((g) => g.name).join(', ') || 'Empty.'}</Text>
      <Inline space="space.100">
        <Textfield placeholder="Automation account ID" {...register('allow')} />
        <Button isDisabled={busy} onClick={() => run('allowlist', { op: 'addAllowlist', accountId: v('allow') })}>Add</Button>
        <Button isDisabled={busy} onClick={() => run('allowlist', { op: 'removeAllowlist', accountId: v('allow') })}>Remove</Button>
      </Inline>

      {result('allowlist')}
      <Text>List the account each Jira Automation rule runs as (including "Automation for Jira"), then add every one to the allowlist BEFORE its rule is switched on. The setup check names any that are not on the allowlist.</Text>
      <Inline space="space.100">
        <Textfield placeholder="Rule actor account IDs, comma separated (leave empty if there are no rules)" {...register('ruleActors')} />
        <Button isDisabled={busy} onClick={() => run('rules', { op: 'declareRuleActors', accountIds: v('ruleActors').split(',').map((x) => x.trim()).filter(Boolean) })}>Save rule actors</Button>
      </Inline>

      {result('rules')}
      <Heading as="h3">Status names</Heading>
      <Text>{`Ready for review: ${view.statusNames.ready.join(', ')}. Done: ${view.statusNames.done.join(', ')}.`}</Text>
      <Inline space="space.100">
        <Textfield placeholder="Ready status names, comma separated" {...register('ready')} />
        <Textfield placeholder="Done status names, comma separated" {...register('done')} />
        <Button isDisabled={busy} onClick={() => run('status', { op: 'setStatusNames', ready: v('ready'), done: v('done') })}>Save</Button>
      </Inline>

      {result('status')}
      <Heading as="h3">Request type field</Heading>
      <Text>{view.requestTypeFieldId ? `The validator reads the request type from ${view.requestTypeFieldId} only.` : 'Not set: the validator asks the Service Management request API for the request type.'}</Text>
      <Inline space="space.100">
        <Textfield placeholder="Field ID, for example customfield_10010 (empty clears it)" {...register('rtField')} />
        <Button isDisabled={busy} onClick={() => run('field', { op: 'setRequestTypeField', fieldId: v('rtField').trim() === '' ? null : v('rtField').trim() })}>Save</Button>
      </Inline>

      {result('field')}
      <Heading as="h3">Time zone</Heading>
      <Text>{view.timeZoneKnown ? `Times in refusal messages are shown in ${view.timeZone}, taken from your Jira profile when you open this page.` : 'Times in refusal messages are shown in UTC, because no time zone is saved yet. Open this page as an admin whose Jira profile has a time zone.'}</Text>

      <Heading as="h3">Sample requester</Heading>
      <Text>{view.seedRequester ? `Sample requests that are not Leo's are raised by ${view.seedRequester.name}.` : 'Not set. Choose a second real person (not you) when the sample loader asks.'}</Text>
      <Inline space="space.100">
        <Textfield placeholder="Second real account ID" {...register('requester')} />
        <Button isDisabled={busy} onClick={() => run('requester', { op: 'setSeedRequester', accountId: v('requester') })}>Set requester</Button>
      </Inline>

      {result('requester')}
      <Heading as="h3">Preset</Heading>
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={view.preset === 'Demo' ? 'new' : 'success'}>{view.preset === 'Demo' ? 'Demo ladder (SIMULATED)' : 'Standard'}</Lozenge>
        <Button isDisabled={busy || view.preset === 'Standard'} onClick={() => run('preset', { op: 'setPreset', preset: 'Standard' })}>Switch to Standard (deletes Demo data)</Button>
        <Button isDisabled={busy || view.preset === 'Demo'} onClick={() => run('preset', { op: 'setPreset', preset: 'Demo' })}>Switch to Demo ladder</Button>
      </Inline>

      {result('preset')}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
