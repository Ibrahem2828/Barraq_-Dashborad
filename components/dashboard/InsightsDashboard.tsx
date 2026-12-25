"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAdmin } from "@/components/providers/AdminProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/ui/MetricCard";
import { ErrorState, LoadingState, EmptyState } from "@/components/ui/States";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { canMutatePlatform } from "@/lib/auth/overview-scope";
import { useLocale, useDictionary } from "@/lib/i18n/useDictionary";
import { checkedReport, checkedProfile, fraction, validPeriod, type Period, type Insights, type Directory, type Student } from "./insightModel";
import { formatDate, formatNumber, localeTagFor } from "@/lib/i18n/formats";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const WORD_KEYS = {
  created: "insightsWordCreated",
  submitted: "jobStatusSubmitted",
  queued: "jobStatusQueued",
  processing: "jobStatusProcessing",
  validating: "jobStatusValidating",
  output_ready: "insightsWordOutputReady",
  materializing: "insightsWordMaterializing",
  completed: "statusCompleted",
  failed: "insightsWordFailed",
  canceled: "jobStatusCanceled",
  cancelled: "insightsWordCancelled",
  validation: "insightsWordValidation",
  timeout: "insightsWordTimeout",
  connection: "insightsWordConnection",
  capacity: "insightsWordCapacity",
  other: "libraryCategoryOther",
  job: "insightsWordJob",
  plan: "insightsWordPlan",
  progress: "insightsWordProgress",
  focus: "insightsWordFocus",
  support: "insightsWordSupport",
  support_message: "insightsWordSupportMessage",
  payment: "insightsWordPayment",
  summary: "insightsWordSummary",
  pending: "paymentsPending",
  credited: "insightsWordCredited",
  rejected: "paymentsRejected",
  open: "ticketOpen",
  closed: "ticketClosed",
  resolved: "ticketResolved",
  waiting_user: "insightsWordWaitingUser",
  in_progress: "insightsWordInProgress",
  running: "insightsWordRunning",
  task_completed: "insightsWordTaskCompleted",
  task_skipped: "insightsWordTaskSkipped",
  task_reopened: "insightsWordTaskReopened",
  plan_created: "insightsWordPlanCreated",
  plan_completed: "insightsWordPlanCompleted",
  plan_cancelled: "insightsWordPlanCancelled"
} as const satisfies Record<string, keyof Dictionary>;

function useLabels() {
  const locale=useLocale();
  const dictionary=useDictionary();
  const na=dictionary.insightsUnavailable;
  const tag=localeTagFor(locale);
  const n=(v:number|null|undefined)=>typeof v==="number"&&Number.isFinite(v)?formatNumber(v,locale,{maximumFractionDigits:2}):na;
  const date=(v:string|null,zone:string)=>v?(formatDate(v,locale,{timeZone:zone,dateStyle:"medium",timeStyle:"short"})??na):na;
  const word=(v:string)=>Object.hasOwn(WORD_KEYS,v)?dictionary[WORD_KEYS[v as keyof typeof WORD_KEYS]]:na;
  return {locale,tag,dictionary,na,n,date,word};
}

function Facts({rows}:{rows:[string,ReactNode][]}) {
  return <dl>{rows.map(([label,value],i)=><div className="bi-row" key={i}>
    <dt>{label}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>;
}

function Summary({data:d}:{data:Insights}){
  const {dictionary,n,na,tag,locale}=useLabels();
  const {counts:c,funnel:f,operations:o,cash}=d;
  const ratio=(a:number,b:number)=>fraction(a,b,tag)??na;
  const steps:[string,number][]=[
    [dictionary.insightsRegistered,f.signups],[dictionary.insightsVerified,f.verified],
    [dictionary.insightsProfileComplete,f.setup],[dictionary.insightsRecordedActivity,f.activated]];
  return <>
    <div className="metrics-grid">
      <MetricCard title={dictionary.insightsStudentAccounts} value={n(c.registered_now)} icon="users" tone="purple"
        detail={dictionary.insightsCurrentlyVerified+" · "+n(c.verified_now)} />
      <MetricCard title={dictionary.insightsLastDayActive} value={n(c.daily)} icon="quiz" tone="green"
        detail={dictionary.insightsTrailingSevenDays+" · "+n(c.weekly)} />
      <MetricCard title={dictionary.insightsReportedTokens} value={n(o.tokens)} icon="spark" tone="blue"
        detail={dictionary.insightsMeteredJobs+" · "+n(o.metered)} />
      <MetricCard title={dictionary.insightsPendingReview} value={n(cash?.pending_now)} icon="credit" tone="gold"
        detail={dictionary.insightsShamCashNow} />
    </div>
    <p className="bi-callout">{dictionary.insightsActivityCountsAIRequestsPlanCreationStudy}</p>
    <div className="bi-grid">
      <Card className="bi-box"><h2>{dictionary.insightsNewStudentActivation}</h2>
        <p>{dictionary.insightsJoinedInRangeByCurrentVerificationAnd}</p>
        {steps.map(([label,count])=><div key={label} className="bi-step">
          <div className="bi-row"><span>{label}</span><strong>{n(count)} · {ratio(count,f.signups)}</strong></div>
          {f.signups>0 && <meter aria-label={label} value={count} max={f.signups}/>}</div>)}
        <Facts rows={[[dictionary.insightsVerifiedFreeToPaid,d.free_to_paid==null?na:n(d.free_to_paid)+" · "+ratio(d.free_to_paid,f.signups)],
          [dictionary.insightsNewStudentsWithWalletCredit,cash?ratio(cash.paying_signups,f.signups):na]]}/>
        <small>{dictionary.insightsShareOfSignupsWithAPaidActivation}</small>
      </Card>
      <Card className="bi-box"><h2>{dictionary.insightsActivityAndRetention}</h2>
        <Facts rows={[[dictionary.insightsActive,n(c.active)],[dictionary.insightsNoTrackedActivity,n(c.inactive)],
          [dictionary.insightsActiveInPriorPeriod,n(c.previous)],[dictionary.insightsReturned,n(c.retained)],
          [dictionary.insightsRetention,ratio(c.retained,c.previous)],
          [dictionary.insightsMeanAIOutputRating,d.ratings?.mean==null?na:n(d.ratings.mean)+" / 5"],
          [dictionary.insightsRatings,n(d.ratings?.count)],[dictionary.insightsStudentSatisfaction,na]]}/>
        <small>{dictionary.insightsComparedWithThePrecedingEqualLengthPeriod}</small>
      </Card>
      <Card className="bi-box"><h2>{dictionary.insightsFeatureAdoption}</h2>
        <p>{dictionary.insightsDistinctStudentsEvents}</p>
        <Facts rows={([["summaries",dictionary.insightsSummaries],["plans",dictionary.colPlans],["focus",dictionary.insightsFocus],["jobs",dictionary.metricAiJobs]] as const)
          .map(([k,label])=>[label,n(d[k].users)+" · "+n(d[k].events)])}/>
        <h3>{dictionary.insightsOperationsWatch}</h3>
        <Facts rows={[[dictionary.insightsDispatchFailuresNow,n(o.dispatch_failed_now)],
          [dictionary.insightsFailedJobsCreatedInRange,n(o.status.failed??0)],
          [dictionary.insightsBelowOneJobReserve,n(cash?.low_now)]]}/>
      </Card>
      <Card className="bi-box"><h2>{dictionary.insightsCollectionsAndBudget}</h2>
        <Facts rows={[[dictionary.insightsRecognizedRevenue,na],[dictionary.insightsActualProviderCharge,na],
          [dictionary.insightsRecordedCostEstimate,o.estimated_usd?o.estimated_usd+" USD":na],
          [dictionary.insightsJobsWithPositiveEstimates,n(o.estimated_jobs)]]}/>
        <h3>{dictionary.insightsShamCashCreditedInRange}</h3>
        {!cash?<p>{na}</p>:cash.collections.length===0?<p>{dictionary.insightsNoCreditsPosted}</p>:
          cash.collections.map(row=><div key={row.currency} className="bi-row"><span>{n(row.payments)} {dictionary.insightsPayments}</span>
            {row.amount===null?<strong role="alert">{dictionary.insightsLedgerMismatchReviewEntries}</strong>:
              <bdi dir="ltr">{row.amount} {row.currency}</bdi>}</div>)}
        {cash && <Link href={"/"+locale+"/subscriptions"}>{dictionary.insightsOpenPayments}</Link>}
      </Card>
    </div></>;
}

function Operations({data}:{data:Insights}) {
  const {dictionary,n,word,na}=useLabels();
  const o=data.operations;
  return <div className="bi-grid">
    <Card className="bi-box"><h2>{dictionary.insightsJobStates}</h2>
      <Facts rows={Object.entries(o.status).map(([k,v])=>[word(k),n(v)])}/>
      {!data.jobs.events && <p>{dictionary.insightsNoJobsInRange}</p>}
      <Facts rows={[[dictionary.insightsMeanSecondsToCompletion,n(o.mean_seconds)],
        [dictionary.insightsCompletedJobsWithTimestamps,n(o.timed)],
        [dictionary.insightsRecordedTokens,n(o.tokens)],[dictionary.insightsMeteredJobs2,n(o.metered)]]}/>
    </Card>
    <Card className="bi-box"><h2>{dictionary.insightsProvidersAndModels}</h2>
      <p>{dictionary.insightsProviderNumbersApplyToThisViewOnly}</p>
      {o.models.map((m,i)=><div className="bi-row" key={i}><span>{dictionary.insightsProvider} {n(m.provider)} · <bdi>{m.model??na}</bdi></span><strong>{n(m.n)} · {n(m.tokens)}</strong></div>)}
      {o.more_models && <small>{dictionary.insightsTop20ByJobVolume}</small>}
      <Facts rows={[[dictionary.insightsRecordedEstimateInUSD,o.estimated_usd??na],[dictionary.insightsProviderInvoice,na]]}/>
    </Card>
    <Card className="bi-box"><h2>{dictionary.insightsFailureGroups}</h2>
      <Facts rows={Object.entries(o.errors).map(([k,v])=>[word(k),n(v)])}/>
      <h3>{dictionary.insightsFailureDaysByJobCreation}</h3>
      {!o.failures.length && <p>{dictionary.insightsNoRecordedFailures}</p>}
      <Facts rows={o.failures.map(r=>[r.day,n(r.n)])}/>
    </Card>
  </div>;
}

function Pager({page,move,more}:{page:number;move:(p:number)=>void;more:boolean}) {
  const {dictionary,n}=useLabels();
  return <div className="bi-controls bi-nav">
    <Button variant="secondary" disabled={page===1} onClick={()=>move(page-1)}>{dictionary.previous}</Button>
    <span role="status">{dictionary.page} {n(page)}</span>
    <Button variant="secondary" disabled={!more} onClick={()=>move(page+1)}>{dictionary.next}</Button>
  </div>;
}

const policy = {retry:false,gcTime:0,staleTime:0,refetchOnWindowFocus:true} as const;

function Profile({id,range,owner,back}:{id:number;range:Period;owner:number;back:()=>void}) {
  const [page,move]=useState(1);
  const {dictionary,n,na,word,date}=useLabels();
  const result=useQuery({...policy,queryKey:["bi-profile",owner,id,range,page],queryFn:async()=>{
    const r=await api.get<Student>(endpoints.admin.insightStudents+id+"/profile/",{...range,page});
    return checkedProfile(r.data,id);
  }});
  const p=result.data;
  const yes=(v:boolean)=>v?dictionary.yes:dictionary.no;
  return <>
    <div><Button variant="secondary" onClick={back}>{dictionary.insightsBackToStudents}</Button></div>
    {result.isFetching?<LoadingState/>:result.isError||!p?<ErrorState message={dictionary.insightsUnableToAccessThisProfile} onRetry={()=>void result.refetch()}/>:
    <div className="bi-grid">
      <Card className="bi-box"><h2><bdi>{p.name}</bdi> · #{id}</h2>
        <Facts rows={[[dictionary.insightsRegistered2,date(p.registered,p.timezone)],[dictionary.insightsVerified2,yes(p.verified)],
          [dictionary.colStage,p.academic?.stage||na],[dictionary.insightsGrade,p.academic?.grade||na],
          [dictionary.insightsMajor,p.academic?.major||na],[dictionary.insightsDailyStudyHours,n(p.academic?.hours)],
          [dictionary.insightsSetupComplete,p.academic?yes(p.academic.setup):na],
          [dictionary.insightsLastRecordedLogin,date(p.last_login,p.timezone)],
          [dictionary.insightsFullLoginHistory,na],[dictionary.insightsAcquisitionChannel,na]]}/>
      </Card>
      <Card className="bi-box"><h2>{dictionary.insightsUsageAndService}</h2>
        <Facts rows={[[dictionary.metricAiJobs,n(p.features.jobs)],[dictionary.insightsSummaries,n(p.features.summaries)],
          [dictionary.colPlans,n(p.features.plans)],[dictionary.insightsFocus2,n(p.features.focus)],
          [dictionary.insightsSupportTickets,n(p.support)],[dictionary.insightsTopUpRequests,n(p.cash?.payments)],
          [dictionary.insightsPostedNow,n(p.cash?.balance)],[dictionary.insightsReservedNow,n(p.cash?.reserved)],
          [dictionary.insightsAvailableNow,n(p.cash?.available)]]}/>
      </Card>
      <Card className="bi-box"><h2>{dictionary.insightsActivityTimeline}</h2>
        <small>{dictionary.insightsEventTimeAndCurrentStateContentOmitted}</small>
        <ol className="bi-list">{p.timeline.map((r,i)=><li className="bi-row" key={i}>
          <div>{word(r.category)}{r.code?" · "+word(r.code):""}</div>
          <time dateTime={r.at}>{date(r.at,p.timezone)}</time></li>)}</ol>
        {!p.timeline.length && <EmptyState/>}
        <Pager page={page} move={move} more={p.more}/>
      </Card>
    </div>}
  </>;
}

function People({range,low,owner}:{range:Period;low:number|null;owner:number}){
  const {dictionary,n}=useLabels();
  const [params,filter]=useState({student:"",segment:"all",page:1});
  const [selected,open]=useState<number>();
  const result=useQuery({...policy,enabled:selected==null,queryKey:["bi-students",owner,range,params],queryFn:async()=>{
    const {data}=await api.get<Directory>(endpoints.admin.insightStudents,{...range,...params});
    if(!Array.isArray(data.items)||typeof data.more!=="boolean" ||
        data.items.some(row=>!Number.isSafeInteger(row.id)||typeof row.engaged!=="boolean")) throw Error("Invalid directory");
    return data;
  }});
  if(selected!==undefined)return <Profile owner={owner} id={selected} range={range} back={()=>open(undefined)}/>;
  return <Card className="bi-box">
    <h2>{dictionary.insightsStudent360}</h2>
    <form className="bi-controls" onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      filter({student:String(f.get("student")||""),segment:String(f.get("segment")),page:1});
    }}>
      <Field label={dictionary.insightsStudentID}>{props=><TextInput {...props} name="student" dir="ltr" inputMode="numeric"
        pattern="[1-9][0-9]{0,17}" defaultValue={params.student}/>}</Field>
      <Field label={dictionary.insightsSegment}>{props=><Select {...props} defaultValue={params.segment} name="segment">
        <option value="all">{dictionary.insightsAllStudents}</option>
        <option value="active">{dictionary.insightsActive2}</option>
        <option value="inactive">{dictionary.insightsInactive}</option>
        {low!==null&&<option value="low">{dictionary.insightsAvailableBelow} {n(low)}</option>}
      </Select>}</Field>
      <Button type="submit">{dictionary.insightsFilterStudents}</Button>
    </form>
    {result.isFetching?<LoadingState/>:result.isError||!result.data?<ErrorState message={dictionary.insightsUnableToLoadStudentsCheckAccess} onRetry={()=>void result.refetch()}/>:<>
      {!result.data.items.length&&<EmptyState/>}
      <ul className="bi-list">{result.data.items.map(r=><li className="bi-row" key={r.id}>
        <strong><bdi>{r.full_name}</bdi> · #{r.id}</strong>
        <span>{r.engaged?dictionary.active:dictionary.insightsInactive2}</span>
        <Button variant="secondary" aria-label={dictionary.insightsStudentProfile+" "+r.id} onClick={()=>open(r.id)}>{dictionary.insightsOpenProfile}</Button>
      </li>)}</ul>
      <Pager page={params.page} more={result.data.more} move={page=>filter({...params,page})}/>
    </>}
  </Card>;
}

function Report({owner,students}:{owner:number;students:boolean}) {
  const {dictionary}=useLabels();
  const [tab,choose]=useState("overview");
  const [range,apply]=useState<Period>();
  const [invalid,warn]=useState(false);
  const result=useQuery({...policy,queryKey:["bi-report",owner,range],queryFn:async()=>{
    const r=await api.get<Insights>(endpoints.admin.insights,range);
    return checkedReport(r.data,range);
  }});
  const data=result.data;
  const options=[["overview",dictionary.insightsEngagementAndCollections],["operations",dictionary.aiJobs]];
  if(students)options.push(["people",dictionary.insightsStudent3602]);
  return <div className="insight">
    <PageHeader title={dictionary.insights} description={dictionary.insightsStudentMetricsByServerCalendar}
      actions={<Button variant="secondary" disabled={result.isFetching} onClick={()=>void result.refetch()}>{dictionary.refreshData}</Button>}/>
    <Card className="bi-box">
      <form className="bi-controls" key={data?.start+"-"+data?.end} onSubmit={e=>{
        e.preventDefault();
        const raw=new FormData(e.currentTarget);
        const next={start:String(raw.get("start")),end:String(raw.get("end"))};
        warn(!validPeriod(next));
        if(validPeriod(next))apply(next);
      }}>
        <Field label={dictionary.insightsStart}>{props=><TextInput {...props} type="date" name="start" defaultValue={data?.start??range?.start} required/>}</Field>
        <Field label={dictionary.insightsEnd}>{props=><TextInput {...props} type="date" name="end" defaultValue={data?.end??range?.end} required/>}</Field>
        <Button type="submit" disabled={result.isFetching}>{dictionary.insightsApplyDates}</Button>
      </form>
      {invalid&&<p role="alert">{dictionary.insightsChoose1To90DaysInOrder}</p>}
      <div className="bi-controls bi-nav" role="group" aria-label={dictionary.insights}>
        {options.map(([id,text])=><Button key={id} aria-pressed={tab===id} variant={tab===id?"primary":"secondary"} onClick={()=>choose(id)}>{text}</Button>)}
      </div>
    </Card>
    {result.isFetching?<LoadingState/>:result.isError||!data?<ErrorState message={dictionary.insightsCouldNotLoadTheReportCheckPermissions} onRetry={()=>void result.refetch()}/>:<>
      <div className="bi-caption" role="status"><bdi dir="ltr">{data.start} — {data.end} · {data.timezone}</bdi></div>
      {tab==="people"&&students?<People key={data.start+data.end} owner={owner} range={{start:data.start,end:data.end}} low={data.cash?.low_threshold??null}/>:
        tab==="operations"?<Operations data={data}/>:<Summary data={data}/>}
    </>}
  </div>;
}

export function InsightsDashboard(){
  const {admin}=useAdmin();
  const {dictionary}=useLabels();
  if(!admin||!canMutatePlatform(admin,"analytics.view")) return <EmptyState title={dictionary.insightsPlatformAnalyticsAccessRequired}/>;
  return <Report key={admin.id} owner={admin.id} students={canMutatePlatform(admin,"users.view")&&canMutatePlatform(admin,"students.view")}/>;
}
