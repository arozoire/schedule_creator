// Weekly wall-clock projection; execution and date exceptions remain server-side.
export function weeklySegments(schedules) {
  const days = Array.from({length:7},()=>[]);
  const minutes = value => {const [h,m]=value.split(':').map(Number);return h*60+m;};
  for(const schedule of schedules) for(const slot of schedule.time_slots || []) {
    const start=minutes(slot.start),end=minutes(slot.end);
    for(const day of slot.weekdays) {
      if(end>start) days[day].push({schedule,start,end});
      else {
        days[day].push({schedule,start,end:1440});
        if(end>0) days[(day+1)%7].push({schedule,start:0,end});
      }
    }
  }
  for(const day of days) {
    day.sort((a,b)=>a.start-b.start || b.end-a.end);
    let cluster=[],ends=[];
    const finish=()=>{for(const segment of cluster) segment.lanes=ends.length;cluster=[];ends=[];};
    for(const segment of day) {
      if(cluster.length && ends.every(end=>end<=segment.start)) finish();
      let lane=ends.findIndex(end=>end<=segment.start);
      if(lane<0) lane=ends.length;
      ends[lane]=segment.end;segment.lane=lane;cluster.push(segment);
    }
    finish();
  }
  return days;
}

// An automatic profile the user chose to see as one more day, not as a week.
export const isDayProfile = (profile) => !!profile?.activation && profile.show_as_day === true;

// All the slots of a day profile on a single day, overnight ones wrapped.
export function daySegments(schedules) {
  const copies = schedules.map((source) => ({...source, source, time_slots: (source.time_slots || []).map((slot) => ({...slot, weekdays: [0,1,2,3,4,5,6]}))}));
  return weeklySegments(copies)[0].map((segment) => ({...segment, schedule: segment.schedule.source}));
}

// The extra days of the week on screen: the viewed profile itself, or the day
// profiles with schedules on the devices of the viewed group.
export function extraDays(config, profile, group, schedules) {
  const own = isDayProfile(profile);
  return (own ? [profile] : (config.profiles || []).filter((p) => isDayProfile(p) && p.id !== profile?.id))
    .map((p) => ({profile: p, own, schedules: own ? schedules : (config.schedules || []).filter((s) => s.profile_id === p.id && s.target_entity_ids.some((id) => group?.entity_ids?.includes(id)))}))
    .filter((day) => own || day.schedules.length)
    .map((day) => ({...day, segments: daySegments(day.schedules)}));
}
