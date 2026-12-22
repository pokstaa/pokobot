import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, SafeAreaView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';

const POKOBOT_URL = 'https://pokstaa.github.io/pokobot/';
const PUMP_URL = 'https://pump.fun/board';

export default function App() {
  const [tab, setTab] = useState('pump');
  const [pumpReady, setPumpReady] = useState(false);
  const [pokoReady, setPokoReady] = useState(false);
  const pokoRef = useRef(null);
  const pumpRef = useRef(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'pump' && pumpRef.current) {
        pumpRef.current.goBack();
        return true;
      }
      if (tab === 'poko' && pokoRef.current) {
        pokoRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [tab]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#080808" />
      <View style={styles.top}>
        <View style={styles.brand}><Text style={styles.brandText}>POKOBOT</Text><Text style={styles.brandSub}>PRIVATE LAUNCH PAD</Text></View>
        <View style={styles.tabs}>
          <TouchableOpacity onPress={() => setTab('poko')} style={[styles.tab, tab === 'poko' && styles.active]}><Text style={[styles.tabText, tab === 'poko' && styles.activeText]}>POKOBOT</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setTab('pump')} style={[styles.tab, tab === 'pump' && styles.active]}><Text style={[styles.tabText, tab === 'pump' && styles.activeText]}>PUMP LIVE ↗</Text></TouchableOpacity>
        </View>
      </View>
      <View style={styles.browser}>
        <View style={[styles.web, tab !== 'poko' && styles.hidden]}>
          <WebView ref={pokoRef} source={{ uri: POKOBOT_URL }} style={styles.web} javaScriptEnabled domStorageEnabled sharedCookiesEnabled allowsBackForwardNavigationGestures setSupportMultipleWindows={false} onLoadEnd={() => setPokoReady(true)} />
        </View>
        <View style={[styles.web, tab !== 'pump' && styles.hidden]}>
          <WebView ref={pumpRef} source={{ uri: PUMP_URL }} style={styles.web} javaScriptEnabled domStorageEnabled sharedCookiesEnabled allowsBackForwardNavigationGestures setSupportMultipleWindows={false} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} onLoadEnd={() => setPumpReady(true)} />
        </View>
      </View>
      <View style={styles.footer}><Text style={styles.footerText}>{tab === 'pump' ? (pumpReady ? 'LIVE PUMP.FUN · REAL SITE' : 'CONNECTING TO PUMP.FUN…') : (pokoReady ? 'POKOBOT INTELLIGENCE DESK' : 'CONNECTING TO POKOBOT…')}</Text><TouchableOpacity onPress={() => (tab === 'pump' ? pumpRef.current : pokoRef.current)?.reload()}><Text style={styles.reload}>↻ RELOAD</Text></TouchableOpacity></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#080808' },
  top: { height: 62, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#242424', backgroundColor: '#090909' },
  brand: { justifyContent: 'center' },
  brandText: { color: '#f5f5f5', fontSize: 13, fontWeight: '900', letterSpacing: 2 },
  brandSub: { color: '#777', fontSize: 7, letterSpacing: 1.5, marginTop: 3 },
  tabs: { flexDirection: 'row', backgroundColor: '#151515', borderRadius: 8, padding: 3 },
  tab: { paddingVertical: 9, paddingHorizontal: 11, borderRadius: 6 },
  active: { backgroundColor: '#c5ff67' },
  tabText: { color: '#aaa', fontSize: 10, fontWeight: '800', letterSpacing: .5 },
  activeText: { color: '#080808' },
  browser: { flex: 1, backgroundColor: '#080808' },
  web: { flex: 1, backgroundColor: '#080808' },
  hidden: { display: 'none' },
  footer: { height: 27, paddingHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#222', backgroundColor: '#090909' },
  footerText: { color: '#777', fontSize: 8, letterSpacing: .8 },
  reload: { color: '#aaa', fontSize: 9, fontWeight: '800' }
});