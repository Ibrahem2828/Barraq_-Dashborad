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
import { AR_LOCALE_TAG, EN_LOCALE_TAG } from "@/lib/i18n/formats";

const words:Record<string,[string,string]> = {
  created:["جديدة","Created"],submitted:["أُرسلت","Submitted"],queued:["في الانتظار","Queued"],
  processing:["قيد المعالجة","Processing"],validating:["قيد التحقق","Validating"],output_ready:["المخرجات جاهزة","Output ready"],
  materializing:["حفظ النتيجة","Saving"],completed:["مكتملة","Completed"],failed:["فاشلة","Failed"],
  canceled:["ملغاة","Canceled"],cancelled:["ملغاة","Cancelled"],validation:["التحقق","Validation"],
  timeout:["انتهاء المهلة","Timeout"],connection:["اتصال","Connection"],capacity:["حدود الخدمة","Capacity"],other:["أخرى","Other"],
  job:["طلب ذكاء اصطناعي","AI request"],plan:["خطة","Plan"],progress:["تقدم دراسي","Study progress"],
  focus:["تركيز","Focus"],support:["تذكرة دعم","Support ticket"],support_message:["تفاعل دعم","Support interaction"],
  payment:["طلب شحن","Top-up request"],summary:["ملخص","Summary"],pending:["قيد المراجعة","Pending"],
  credited:["أضيف الرصيد","Credited"],rejected:["مرفوض","Rejected"],open:["مفتوحة","Open"],closed:["مغلقة","Closed"],
  resolved:["محلولة","Resolved"],waiting_user:["بانتظار الطالب","Waiting"],in_progress:["قيد المتابعة","In progress"],
  running:["جارية","Running"],task_completed:["إنجاز مهمة","Task completed"],task_skipped:["تجاوز مهمة","Task skipped"],
  task_reopened:["إعادة فتح مهمة","Task reopened"],plan_created:["إنشاء خطة","Plan created"],
  plan_completed:["إنجاز خطة","Plan completed"],plan_cancelled:["إلغاء خطة","Plan cancelled"]
};

function useLabels() {
  const locale=useLocale();
  const t=(ar:string,en:string)=>locale==="ar"?ar:en;
  const na=t("غير متاح","Unavailable");
  const tag=t(AR_LOCALE_TAG, EN_LOCALE_TAG);
  const n=(v:number|null|undefined)=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString(tag,{maximumFractionDigits:2}):na;
  const date=(v:string|null,zone:string)=>v?new Date(v).toLocaleString(tag,{timeZone:zone,dateStyle:"medium",timeStyle:"short"}):na;
  const word=(v:string)=>Object.hasOwn(words,v)?words[v][locale==="ar"?0:1]:na;
  return {locale,tag,t,na,n,date,word};
}

function Facts({rows}:{rows:[string,ReactNode][]}) {
  return <dl>{rows.map(([label,value],i)=><div className="bi-row" key={i}>
    <dt>{label}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>;
}

function Summary({data:d}:{data:Insights}){
  const {t,n,na,tag,locale}=useLabels();
  const {counts:c,funnel:f,operations:o,cash}=d;
  const ratio=(a:number,b:number)=>fraction(a,b,tag)??na;
  const steps:[string,number][]=[
    [t("تسجيل","Registered"),f.signups],[t("حساب موثّق","Verified"),f.verified],
    [t("ملف دراسي مكتمل","Profile complete"),f.setup],[t("نشاط مسجّل","Recorded activity"),f.activated]];
  return <>
    <div className="metrics-grid">
      <MetricCard title={t("حسابات الطلاب","Student accounts")} value={n(c.registered_now)} icon="users" tone="purple"
        detail={t("الموثّقون حاليًا","Currently verified")+" · "+n(c.verified_now)} />
      <MetricCard title={t("النشطون في آخر يوم","Last-day active")} value={n(c.daily)} icon="quiz" tone="green"
        detail={t("آخر سبعة أيام","Trailing seven days")+" · "+n(c.weekly)} />
      <MetricCard title={t("التوكنات المسجّلة","Reported tokens")} value={n(o.tokens)} icon="spark" tone="blue"
        detail={t("طلبات لها قراءة","Metered jobs")+" · "+n(o.metered)} />
      <MetricCard title={t("بانتظار مراجعة الدفع","Pending review")} value={n(cash?.pending_now)} icon="credit" tone="gold"
        detail={t("شام كاش الآن","Sham Cash now")} />
    </div>
    <p className="bi-callout">{t("النشاط يعني إنشاء طلب ذكاء اصطناعي أو خطة أو تسجيل تقدم أو جلسة تركيز. تنتهي نوافذ النشاط بتاريخ نهاية الفترة. اليوم الجاري جزئي.",
      "Activity counts AI requests, plan creation, study progress or focus sessions. Windows end on the selected end date. Today is partial.")}</p>
    <div className="bi-grid">
      <Card className="bi-box"><h2>{t("تفعيل المسجّلين الجدد","New student activation")}</h2>
        <p>{t("المسجّلون خلال الفترة، بحسب حالة التحقق والملف الحالية ونشاط الفترة.","Joined in range, by current verification and setup and in-range activity.")}</p>
        {steps.map(([label,count])=><div key={label} className="bi-step">
          <div className="bi-row"><span>{label}</span><strong>{n(count)} · {ratio(count,f.signups)}</strong></div>
          {f.signups>0 && <meter aria-label={label} value={count} max={f.signups}/>}</div>)}
        <Facts rows={[[t("انتقال موثّق من المجاني إلى المدفوع","Verified free to paid"),d.free_to_paid==null?na:n(d.free_to_paid)+" · "+ratio(d.free_to_paid,f.signups)],
          [t("حصة من شحنوا من المسجّلين الجدد","New students with wallet credit"),cash?ratio(cash.paying_signups,f.signups):na]]}/>
        <small>{t("النسبة من المسجّلين الجدد الذين انتقلوا من الخطة المجانية بتفعيل مدفوع خلال الفترة. يُحسب الشحن منفصلًا.","Share of signups with a paid activation from the free plan in range. Wallet top-ups are separate.")}</small>
      </Card>
      <Card className="bi-box"><h2>{t("النشاط والعودة","Activity and retention")}</h2>
        <Facts rows={[[t("نشطون","Active"),n(c.active)],[t("بلا نشاط مسجّل","No tracked activity"),n(c.inactive)],
          [t("نشطون في الفترة السابقة","Active in prior period"),n(c.previous)],[t("عادوا خلال الفترة","Returned"),n(c.retained)],
          [t("نسبة العودة","Retention"),ratio(c.retained,c.previous)],
          [t("متوسط تقييم مخرجات الذكاء الاصطناعي","Mean AI output rating"),d.ratings?.mean==null?na:n(d.ratings.mean)+" / 5"],
          [t("عدد التقييمات","Ratings"),n(d.ratings?.count)],[t("رضا الطلاب عن المنتج","Student satisfaction"),na]]}/>
        <small>{t("نقارن بفترة سابقة مساوية في الطول. تقييم الإجابة يخصّ المخرجات فقط.","Compared with the preceding equal-length period. Ratings concern individual outputs.")}</small>
      </Card>
      <Card className="bi-box"><h2>{t("استخدام الميزات","Feature adoption")}</h2>
        <p>{t("الطلاب الفريدون · عدد الأحداث","Distinct students · Events")}</p>
        <Facts rows={([["summaries",t("الملخّصات","Summaries")],["plans",t("الخطط","Plans")],["focus",t("التركيز","Focus")],["jobs",t("طلبات الذكاء","AI jobs")]] as const)
          .map(([k,label])=>[label,n(d[k].users)+" · "+n(d[k].events)])}/>
        <h3>{t("التنبيهات التشغيلية","Operations watch")}</h3>
        <Facts rows={[[t("إخفاقات الإرسال الحالية","Dispatch failures now"),n(o.dispatch_failed_now)],
          [t("طلبات فشلت خلال الفترة بحسب تاريخ الإنشاء","Failed jobs created in range"),n(o.status.failed??0)],
          [t("رصيد أقل من حجز مهمة","Below one job reserve"),n(cash?.low_now)]]}/>
      </Card>
      <Card className="bi-box"><h2>{t("التحصيلات والميزانية","Collections and budget")}</h2>
        <Facts rows={[[t("الإيراد المحاسبي","Recognized revenue"),na],[t("تكلفة المزوّد الفعلية","Actual provider charge"),na],
          [t("التكلفة التقديرية المسجّلة","Recorded cost estimate"),o.estimated_usd?o.estimated_usd+" USD":na],
          [t("طلبات لها تقدير موجب","Jobs with positive estimates"),n(o.estimated_jobs)]]}/>
        <h3>{t("شحنات شام كاش المقيّدة في الفترة","Sham Cash credited in range")}</h3>
        {!cash?<p>{na}</p>:cash.collections.length===0?<p>{t("لم تُقيّد شحنات.","No credits posted.")}</p>:
          cash.collections.map(row=><div key={row.currency} className="bi-row"><span>{n(row.payments)} {t("عملية","payments")}</span>
            {row.amount===null?<strong role="alert">{t("اختلاف في الدفتر، راجع القيود","Ledger mismatch. Review entries.")}</strong>:
              <bdi dir="ltr">{row.amount} {row.currency}</bdi>}</div>)}
        {cash && <Link href={"/"+locale+"/subscriptions"}>{t("فتح مراجعة المدفوعات","Open payments")}</Link>}
      </Card>
    </div></>;
}

function Operations({data}:{data:Insights}) {
  const {t,n,word,na}=useLabels();
  const o=data.operations;
  return <div className="bi-grid">
    <Card className="bi-box"><h2>{t("حالات الطلبات","Job states")}</h2>
      <Facts rows={Object.entries(o.status).map(([k,v])=>[word(k),n(v)])}/>
      {!data.jobs.events && <p>{t("لا توجد طلبات في الفترة.","No jobs in range.")}</p>}
      <Facts rows={[[t("متوسط الثواني من الإرسال إلى الاكتمال","Mean seconds to completion"),n(o.mean_seconds)],
        [t("طلبات مكتملة بتوقيت صالح","Completed jobs with timestamps"),n(o.timed)],
        [t("توكنات مسجّلة","Recorded tokens"),n(o.tokens)],[t("طلبات بقياس متاح","Metered jobs"),n(o.metered)]]}/>
    </Card>
    <Card className="bi-box"><h2>{t("المزوّدون والنماذج","Providers and models")}</h2>
      <p>{t("ترقيم المزوّد خاص بهذا التقرير. تُعرض الطلبات ثم التوكنات المقاسة.","Provider numbers apply to this view only. Jobs then reported tokens.")}</p>
      {o.models.map((m,i)=><div className="bi-row" key={i}><span>{t("مزوّد","Provider")} {n(m.provider)} · <bdi>{m.model??na}</bdi></span><strong>{n(m.n)} · {n(m.tokens)}</strong></div>)}
      {o.more_models && <small>{t("أعلى ٢٠ مجموعة بحسب عدد الطلبات","Top 20 by job volume")}</small>}
      <Facts rows={[[t("تقدير مسجّل بالدولار","Recorded estimate in USD"),o.estimated_usd??na],[t("فاتورة المزوّد","Provider invoice"),na]]}/>
    </Card>
    <Card className="bi-box"><h2>{t("أسباب الإخفاق","Failure groups")}</h2>
      <Facts rows={Object.entries(o.errors).map(([k,v])=>[word(k),n(v)])}/>
      <h3>{t("الأيام التي شهدت إخفاقًا بحسب إنشاء الطلب","Failure days by job creation")}</h3>
      {!o.failures.length && <p>{t("لا إخفاقات مسجّلة.","No recorded failures.")}</p>}
      <Facts rows={o.failures.map(r=>[r.day,n(r.n)])}/>
    </Card>
  </div>;
}

function Pager({page,move,more}:{page:number;move:(p:number)=>void;more:boolean}) {
  const {t,n}=useLabels();
  return <div className="bi-controls bi-nav">
    <Button variant="secondary" disabled={page===1} onClick={()=>move(page-1)}>{t("السابق","Previous")}</Button>
    <span role="status">{t("صفحة","Page")} {n(page)}</span>
    <Button variant="secondary" disabled={!more} onClick={()=>move(page+1)}>{t("التالي","Next")}</Button>
  </div>;
}

const policy = {retry:false,gcTime:0,staleTime:0,refetchOnWindowFocus:true} as const;

function Profile({id,range,owner,back}:{id:number;range:Period;owner:number;back:()=>void}) {
  const [page,move]=useState(1);
  const {t,n,na,word,date}=useLabels();
  const result=useQuery({...policy,queryKey:["bi-profile",owner,id,range,page],queryFn:async()=>{
    const r=await api.get<Student>(endpoints.admin.insightStudents+id+"/profile/",{...range,page});
    return checkedProfile(r.data,id);
  }});
  const p=result.data;
  const yes=(v:boolean)=>v?t("نعم","Yes"):t("لا","No");
  return <>
    <div><Button variant="secondary" onClick={back}>{t("العودة للطلاب","Back to students")}</Button></div>
    {result.isFetching?<LoadingState/>:result.isError||!p?<ErrorState message={t("تعذّر فتح الملف ضمن صلاحيات الجلسة.","Unable to access this profile.")} onRetry={()=>void result.refetch()}/>:
    <div className="bi-grid">
      <Card className="bi-box"><h2><bdi>{p.name}</bdi> · #{id}</h2>
        <Facts rows={[[t("التسجيل","Registered"),date(p.registered,p.timezone)],[t("موثّق","Verified"),yes(p.verified)],
          [t("المرحلة","Stage"),p.academic?.stage||na],[t("المستوى","Grade"),p.academic?.grade||na],
          [t("التخصص","Major"),p.academic?.major||na],[t("ساعات الدراسة اليومية","Daily study hours"),n(p.academic?.hours)],
          [t("اكتمال الملف","Setup complete"),p.academic?yes(p.academic.setup):na],
          [t("آخر دخول مسجّل","Last recorded login"),date(p.last_login,p.timezone)],
          [t("سجل الدخول الكامل","Full login history"),na],[t("قناة الاستقطاب","Acquisition channel"),na]]}/>
      </Card>
      <Card className="bi-box"><h2>{t("الاستخدام والخدمة","Usage and service")}</h2>
        <Facts rows={[[t("طلبات الذكاء","AI jobs"),n(p.features.jobs)],[t("الملخّصات","Summaries"),n(p.features.summaries)],
          [t("الخطط","Plans"),n(p.features.plans)],[t("جلسات التركيز","Focus"),n(p.features.focus)],
          [t("تذاكر الدعم","Support tickets"),n(p.support)],[t("طلبات الشحن","Top-up requests"),n(p.cash?.payments)],
          [t("الرصيد الدفتري الآن","Posted now"),n(p.cash?.balance)],[t("المحجوز الآن","Reserved now"),n(p.cash?.reserved)],
          [t("المتاح الآن","Available now"),n(p.cash?.available)]]}/>
      </Card>
      <Card className="bi-box"><h2>{t("سجل النشاط","Activity timeline")}</h2>
        <small>{t("وقت الحدث وحالته الحالية دون المحتوى.","Event time and current state. Content omitted.")}</small>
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
  const {t,n}=useLabels();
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
    <h2>{t("ملف الطالب الشامل","Student 360")}</h2>
    <form className="bi-controls" onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget);
      filter({student:String(f.get("student")||""),segment:String(f.get("segment")),page:1});
    }}>
      <Field label={t("رقم الطالب","Student ID")}>{props=><TextInput {...props} name="student" dir="ltr" inputMode="numeric"
        pattern="[1-9][0-9]{0,17}" defaultValue={params.student}/>}</Field>
      <Field label={t("الشريحة","Segment")}>{props=><Select {...props} defaultValue={params.segment} name="segment">
        <option value="all">{t("كل الطلاب","All students")}</option>
        <option value="active">{t("نشط خلال الفترة","Active")}</option>
        <option value="inactive">{t("بلا نشاط خلال الفترة","Inactive")}</option>
        {low!==null&&<option value="low">{t("رصيد متاح أقل من","Available below")} {n(low)}</option>}
      </Select>}</Field>
      <Button type="submit">{t("تصفية الطلاب","Filter students")}</Button>
    </form>
    {result.isFetching?<LoadingState/>:result.isError||!result.data?<ErrorState message={t("تعذّر تحميل الطلاب. تحقق من الصلاحيات.","Unable to load students. Check access.")} onRetry={()=>void result.refetch()}/>:<>
      {!result.data.items.length&&<EmptyState/>}
      <ul className="bi-list">{result.data.items.map(r=><li className="bi-row" key={r.id}>
        <strong><bdi>{r.full_name}</bdi> · #{r.id}</strong>
        <span>{r.engaged?t("نشط","Active"):t("بلا نشاط مسجّل","Inactive")}</span>
        <Button variant="secondary" aria-label={t("ملف الطالب","Student profile")+" "+r.id} onClick={()=>open(r.id)}>{t("عرض الملف","Open profile")}</Button>
      </li>)}</ul>
      <Pager page={params.page} more={result.data.more} move={page=>filter({...params,page})}/>
    </>}
  </Card>;
}

function Report({owner,students}:{owner:number;students:boolean}) {
  const {t}=useLabels();
  const dictionary=useDictionary();
  const [tab,choose]=useState("overview");
  const [range,apply]=useState<Period>();
  const [invalid,warn]=useState(false);
  const result=useQuery({...policy,queryKey:["bi-report",owner,range],queryFn:async()=>{
    const r=await api.get<Insights>(endpoints.admin.insights,range);
    return checkedReport(r.data,range);
  }});
  const data=result.data;
  const options=[["overview",t("النشاط والتحصيل","Engagement and collections")],["operations",t("عمليات الذكاء الاصطناعي","AI operations")]];
  if(students)options.push(["people",t("ملف الطالب","Student 360")]);
  return <div className="insight">
    <PageHeader title={dictionary.insights} description={t("مؤشرات الطلاب بحسب التقويم المحلي للخادم","Student metrics by server calendar")}
      actions={<Button variant="secondary" disabled={result.isFetching} onClick={()=>void result.refetch()}>{dictionary.refreshData}</Button>}/>
    <Card className="bi-box">
      <form className="bi-controls" key={data?.start+"-"+data?.end} onSubmit={e=>{
        e.preventDefault();
        const raw=new FormData(e.currentTarget);
        const next={start:String(raw.get("start")),end:String(raw.get("end"))};
        warn(!validPeriod(next));
        if(validPeriod(next))apply(next);
      }}>
        <Field label={t("من تاريخ","Start")}>{props=><TextInput {...props} type="date" name="start" defaultValue={data?.start??range?.start} required/>}</Field>
        <Field label={t("حتى تاريخ","End")}>{props=><TextInput {...props} type="date" name="end" defaultValue={data?.end??range?.end} required/>}</Field>
        <Button type="submit" disabled={result.isFetching}>{t("تطبيق الفترة","Apply dates")}</Button>
      </form>
      {invalid&&<p role="alert">{t("اختر فترة صحيحة من يوم إلى ٩٠ يومًا.","Choose 1 to 90 days in order.")}</p>}
      <div className="bi-controls bi-nav" role="group" aria-label={dictionary.insights}>
        {options.map(([id,text])=><Button key={id} aria-pressed={tab===id} variant={tab===id?"primary":"secondary"} onClick={()=>choose(id)}>{text}</Button>)}
      </div>
    </Card>
    {result.isFetching?<LoadingState/>:result.isError||!data?<ErrorState message={t("تعذّر تحميل التقرير. تحقق من الصلاحية والتواريخ حتى اليوم.","Could not load the report. Check permissions and dates through today.")} onRetry={()=>void result.refetch()}/>:<>
      <div className="bi-caption" role="status"><bdi dir="ltr">{data.start} — {data.end} · {data.timezone}</bdi></div>
      {tab==="people"&&students?<People key={data.start+data.end} owner={owner} range={{start:data.start,end:data.end}} low={data.cash?.low_threshold??null}/>:
        tab==="operations"?<Operations data={data}/>:<Summary data={data}/>}
    </>}
  </div>;
}

export function InsightsDashboard(){
  const {admin}=useAdmin();
  const {t}=useLabels();
  if(!admin||!canMutatePlatform(admin,"analytics.view")) return <EmptyState title={t("هذا التقرير مخصّص لصلاحية التحليلات العامة.","Platform analytics access required.")}/>;
  return <Report key={admin.id} owner={admin.id} students={canMutatePlatform(admin,"users.view")&&canMutatePlatform(admin,"students.view")}/>;
}
