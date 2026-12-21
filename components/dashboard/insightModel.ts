export type Period = {start: string; end: string};
type Feature = { events:number; users:number };
export type Insights = Period & {
  timezone:string; free_to_paid:number|null;
  counts:{registered_now:number;verified_now:number;daily:number;weekly:number;active:number;inactive:number;previous:number;retained:number};
  funnel:{signups:number;verified:number;setup:number;activated:number};
  summaries:Feature; plans:Feature; focus:Feature; jobs:Feature;
  ratings:{count:number;mean:number|null}|null;
  cash:null|{pending_now:number; paying_signups:number; low_threshold:number|null;low_now:number|null;
    collections:{currency:string;amount:string|null;payments:number;matched:number}[]};
  operations:{
    status:Record<string,number>;errors:Record<string,number>;failures:{day:string;n:number}[];
    mean_seconds:number|null;timed:number;tokens:number|null;metered:number;
    estimated_usd:string|null;estimated_jobs:number;dispatch_failed_now:number;
    models:{model:string|null;provider:number|null;n:number;tokens:number|null}[];more_models:boolean;
  };
};
export type Directory = Period & {items:{id:number;full_name:string;engaged:boolean;created_at:string}[];more:boolean};
export type Student = Period & {
  id:number;name:string;registered:string;verified:boolean;last_login:string|null;timezone:string;
  academic:null|{stage:string|null;grade:string;major:string;hours:number|null;setup:boolean};
  features:{jobs:number;plans:number;summaries:number;focus:number};
  support:number|null;
  cash:null|{balance:number;reserved:number;available:number;payments:number};
  timeline:{at:string;category:string;code:string}[];more:boolean;
};

export function validPeriod({start,end}:Period) {
  function day(raw:string) {
    const t=Date.parse(raw+"T00:00:00Z");
    return Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===raw ? t : NaN;
  }
  const span=(day(end)-day(start))/86400000;
  return start>="2000-01-01" && span>=0 && span<90;
}

export function fraction(n:number, total:number, locale:string) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(total) || total<=0 || n<0 || n>total) return null;
  return new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:1}).format(n/total);
}

function count(n:unknown) { return Number.isSafeInteger(n) && Number(n)>=0; }

export function checkedReport(report:Insights, expected?:Period) {
  const {counts,funnel,operations:op,cash}=report;
  if (!validPeriod(report) || (expected && (expected.start!==report.start || expected.end!==report.end))
    || !report.timezone || ![counts.registered_now,counts.verified_now,counts.active,counts.inactive,counts.daily,
      counts.weekly,counts.previous,counts.retained,funnel.signups,funnel.verified,funnel.setup,funnel.activated,
      op.metered,op.timed,op.estimated_jobs,op.dispatch_failed_now,...Object.values(op.status),...Object.values(op.errors)].every(count)
    || (report.free_to_paid!==null && (!count(report.free_to_paid)||report.free_to_paid>funnel.signups))
    || counts.daily>counts.weekly || counts.retained>Math.min(counts.active,counts.previous)
    || funnel.activated>funnel.setup || funnel.setup>funnel.verified || funnel.verified>funnel.signups
    || [report.jobs,report.summaries,report.focus,report.plans].some(f=>!count(f.users)||!count(f.events)||f.users>f.events)
    || !Array.isArray(op.models) || !Array.isArray(op.failures)
    || (op.tokens!==null && !count(op.tokens)) || (op.estimated_usd!==null && !/^\d+\.\d{6}$/.test(op.estimated_usd))
    || (cash!==null && (!count(cash.pending_now)||!count(cash.paying_signups)||!Array.isArray(cash.collections) ||
      cash.collections.some(r=> !/^[A-Z]{3}$/.test(r.currency)||!count(r.payments)||!count(r.matched)||
        (r.amount!==null && (!/^\d+\.\d{2}$/.test(r.amount)||r.matched!==r.payments)))))
  ) throw Error("Invalid report");
  return report;
}

export function checkedProfile(p:Student,id:number) {
  if (p.id!==id || !Array.isArray(p.timeline) || typeof p.more!=="boolean" ||
    ![p.features.jobs,p.features.plans,p.features.summaries,p.features.focus].every(count) ||
    (p.cash!==null && (![p.cash.available,p.cash.balance,p.cash.reserved,p.cash.payments].every(count) ||
      p.cash.balance-p.cash.reserved!==p.cash.available))) throw Error("Invalid profile");
  return p;
}
