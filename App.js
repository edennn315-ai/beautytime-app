import { useEffect, useState, useCallback } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, Alert } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { db, remind } from './lib';

const fmt = d => new Date(d).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAYS = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
const box = { borderWidth: 1, borderColor: '#cbd8d6', borderRadius: 10, padding: 12, backgroundColor: '#fff' };
const H = ({ children }) => <Text style={{ fontSize: 18, fontWeight: '700', marginTop: 12 }}>{children}</Text>;
const Btn = ({ title, onPress, on }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={[box, on && { backgroundColor: '#0f6b66' }]}>
    <Text style={{ color: on ? '#fff' : '#18292c', textAlign: 'center' }}>{title}</Text>
  </Pressable>);
const Row = ({ children }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
const Input = p => <TextInput {...p} placeholderTextColor="#777" style={[box, { textAlign: 'right' }]} />;
const check = ({ error }) => { if (error) Alert.alert('הפעולה נכשלה', error.message); return !error; };

function Auth() {
  const [f, set] = useState({ email: '', password: '', name: '', phone: '' });
  const [isNew, setNew] = useState(false);
  const field = (k, placeholder, more) => <Input placeholder={placeholder} value={f[k]} onChangeText={v => set({ ...f, [k]: v })} {...more} />;
  async function go() {
    const { email, password, name, phone } = f;
    if (isNew && (!name.trim() || phone.length < 9)) return Alert.alert('צריך למלא שם וטלפון');
    check(isNew ? await db.auth.signUp({ email, password, options: { data: { name, phone } } })
      : await db.auth.signInWithPassword({ email, password }));
  }
  return <>
    {isNew && field('name', 'שם')}{isNew && field('phone', 'טלפון', { keyboardType: 'phone-pad' })}
    {field('email', 'אימייל', { autoCapitalize: 'none', keyboardType: 'email-address' })}
    {field('password', 'סיסמה', { secureTextEntry: true })}
    <Btn on title={isNew ? 'הרשמה' : 'כניסה'} onPress={go} />
    <Btn title={isNew ? 'יש לי חשבון' : 'לקוח חדש'} onPress={() => setNew(!isNew)} />
  </>;
}

function Home({ uid }) {
  const [biz, setBiz] = useState(), [services, setServices] = useState([]), [mine, setMine] = useState([]);
  const [service, setService] = useState(), [day, setDay] = useState(), [slots, setSlots] = useState([]);
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const owner = biz?.owner === uid;

  const load = useCallback(async () => {
    const r = await db.from('businesses').select().limit(1).maybeSingle();
    if (!check(r) || !r.data) return;
    setBiz(r.data);
    const s = await db.from('services').select().eq('business_id', r.data.id);
    check(s); setServices(s.data || []);
    let q = db.from('appointments').select().eq('status', 'booked').gt('ends_at', new Date().toISOString()).order('starts_at');
    if (r.data.owner !== uid) q = q.eq('customer', uid);
    const a = await q;
    if (!check(a)) return;
    setMine(a.data);
    if (r.data.owner !== uid) remind(a.data);
  }, [uid]);
  useEffect(() => { load(); }, [load]);

  async function pick(s, d) {
    setService(s); setDay(d); setSlots([]);
    if (!s || !d) return;
    const r = await db.rpc('slots', { p_service: s.id, p_day: key(d) });
    if (check(r)) setSlots(r.data);
  }
  async function book(at) {
    if (check(await db.rpc('book', { p_service: service.id, p_at: at }))) Alert.alert('התור נקבע', fmt(at));
    pick(service, day); load();
  }
  const cancel = id => Alert.alert('לבטל את התור?', '', [{ text: 'לא' },
    { text: 'כן, לבטל', onPress: async () => { check(await db.rpc('cancel', { p_id: id })); pick(service, day); load(); } }]);
  async function saveBiz(change) {
    if (check(await db.from('businesses').update(change).eq('id', biz.id))) load();
  }
  async function block() {
    const at = h => { const d = new Date(day); d.setHours(+h, 0, 0, 0); return d.toISOString(); };
    if (!day || from === '' || !(+to > +from) || +to > 23) return Alert.alert('בחרו יום וטווח שעות תקין');
    if (check(await db.from('appointments').insert({ business_id: biz.id, service: 'זמן חסום', starts_at: at(from), ends_at: at(to) }))) load();
  }
  const dayRow = fn => <Row>{DAYS.map(d => <Btn key={key(d)} on={day && key(day) === key(d)}
    title={d.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' })} onPress={() => fn(d)} />)}</Row>;

  if (!biz) return <><Text>לא נמצא עסק</Text><Btn title="טעינה מחדש" onPress={load} />
    <Btn title="התנתקות" onPress={() => db.auth.signOut()} /></>;
  return <>
    <H>{biz.name}</H>
    <Btn title="רענון" onPress={load} />
    {!owner && <>
      <H>שירות</H>
      <Row>{services.map(s => <Btn key={s.id} on={service?.id === s.id} title={`${s.name} ₪${s.price}`} onPress={() => pick(s, day)} />)}</Row>
      {service && <><H>יום</H>{dayRow(d => pick(service, d))}</>}
      {service && day && <><H>שעה</H><Row>{slots.map(t => <Btn key={t} title={new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} onPress={() => book(t)} />)}</Row>
        {!slots.length && <Text>אין שעות פנויות להצגה</Text>}</>}
    </>}
    <H>{owner ? 'יומן תורים' : 'התורים שלי'}</H>
    {mine.map(a => <View key={a.id} style={box}>
      <Text>{fmt(a.starts_at)} · {a.service}</Text>
      {owner && a.customer_name && <Text selectable>{a.customer_name} {a.phone}</Text>}
      <Btn title="ביטול" onPress={() => cancel(a.id)} />
    </View>)}
    {!mine.length && <Text>אין תורים קרובים</Text>}
    {owner && <>
      <H>ימי עבודה</H>
      <Row>{['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'].map((n, i) => <Btn key={n} title={n} on={biz.days.includes(i)}
        onPress={() => saveBiz({ days: biz.days.includes(i) ? biz.days.filter(x => x !== i) : [...biz.days, i] })} />)}</Row>
      {[['open_hour', 'פתיחה'], ['close_hour', 'סגירה']].map(([k, label]) => <View key={k}>
        <Text>{label}: {biz[k]}:00</Text>
        <Row><Btn title="+" onPress={() => biz[k] < 23 && saveBiz({ [k]: biz[k] + 1 })} />
          <Btn title="−" onPress={() => biz[k] > 0 && saveBiz({ [k]: biz[k] - 1 })} /></Row></View>)}
      <H>חסימת זמן</H>
      {dayRow(setDay)}
      <Input placeholder="משעה (למשל 12)" keyboardType="number-pad" value={from} onChangeText={setFrom} />
      <Input placeholder="עד שעה" keyboardType="number-pad" value={to} onChangeText={setTo} />
      <Btn on title="חסימה" onPress={block} />
    </>}
    <Btn title="התנתקות" onPress={async () => { await remind([]); db.auth.signOut(); }} />
    {!owner && <Btn title="מחיקת החשבון" onPress={() => Alert.alert('למחוק את החשבון וכל התורים?', '', [{ text: 'לא' },
      { text: 'מחיקה', onPress: async () => { if (check(await db.rpc('delete_me'))) { await remind([]); db.auth.signOut({ scope: 'local' }); } } }])} />}
  </>;
}

export default function App() {
  const [session, setSession] = useState(null);
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#f2f5f4' }}>
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
      {session ? <Home uid={session.user.id} /> : <Auth />}
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}
