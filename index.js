(() => {
    const { findByProps, findByStoreName } = vendetta.metro;
    const { React, ReactNative: RN } = vendetta.metro.common;
    const { storage } = vendetta.plugin;
    const toast = m => vendetta.ui.toasts.showToast(m);
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    let running = false;

    const normalize = t => (t || "").normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640]/g, "").toLowerCase();
    const hasMedia = m => m.attachments?.length > 0 ||
        m.embeds?.some(e => ["image", "video", "gifv"].includes(e.type));

    async function request(fn) {
        while (running) {
            try { return await fn(); }
            catch (e) {
                if (e?.status !== 429) throw e;
                await sleep(((e.body?.retry_after ?? 5) + 1) * 1000);
            }
        }
    }

    async function remove(API, channel, ids) {
        if (running) return toast("شغال من قبل");
        running = true;
        let done = 0;
        for (const id of ids) {
            if (!running) break;
            try {
                await request(() => API.del({ url: `/channels/${channel}/messages/${id}` }));
                if (running) done++;
            } catch {}
            await sleep(1500);
        }
        running = false;
        toast(`انمسحت ${done} من ${ids.length}`);
    }

    async function start() {
        if (running) return toast("شغال من قبل");
        const API = findByProps("getAPIBaseURL") ?? findByProps("get", "del", "patch");
        const channel = findByStoreName("ChannelStore").getDMFromUserId((storage.userId || "").trim());
        const me = findByStoreName("UserStore").getCurrentUser().id;
        const word = normalize((storage.word || "").trim());
        const media = storage.media ?? true;
        if (!channel) return toast("ما لقيت الخاص، تأكد من الـID وافتح المحادثة");
        if (!word && !media) return toast("اكتب كلمة أو فعّل الميديا");

        running = true;
        toast("جاري الفحص...");
        const ids = [];
        let before;
        try {
            while (running) {
                const res = await request(() => API.get({
                    url: `/channels/${channel}/messages?limit=100${before ? `&before=${before}` : ""}`
                }));
                const list = res?.body ?? [];
                for (const m of list) {
                    if (m.author.id === me && [0, 19].includes(m.type) &&
                        ((media && hasMedia(m)) || (word && normalize(m.content).includes(word))))
                        ids.push(m.id);
                }
                if (list.length < 100) break;
                before = list[list.length - 1].id;
                await sleep(1000);
            }
        } catch {
            running = false;
            return toast("فشل الفحص");
        }
        if (!running) return toast("توقف الفحص");
        running = false;

        RN.Alert.alert("تأكيد المسح", `لقيت ${ids.length} رسالة. المسح نهائي.`, [
            { text: "إلغاء", style: "cancel" },
            { text: "امسح", style: "destructive", onPress: () => remove(API, channel, ids) }
        ]);
    }

    function Settings() {
        const h = React.createElement;
        const [media, setMedia] = React.useState(storage.media ?? true);
        const text = { color: "#888", fontSize: 16, marginTop: 12 };
        const input = key => h(RN.TextInput, {
            defaultValue: storage[key] || "",
            onChangeText: v => { storage[key] = v; },
            style: { color: "#888", borderWidth: 1, borderColor: "#888", borderRadius: 8, padding: 10, marginTop: 6 }
        });
        const button = (label, color, onPress) => h(RN.TouchableOpacity, {
            onPress,
            style: { backgroundColor: color, borderRadius: 8, padding: 14, marginTop: 16, alignItems: "center" }
        }, h(RN.Text, { style: { color: "#fff", fontSize: 16 } }, label));

        return h(RN.ScrollView, { style: { padding: 16 } },
            h(RN.Text, { style: text }, "ID الشخص"), input("userId"),
            h(RN.Text, { style: text }, "الكلمة (اختياري)"), input("word"),
            h(RN.Text, { style: text }, "امسح الصور والمقاطع والملفات"),
            h(RN.Switch, { value: media, onValueChange: v => { storage.media = v; setMedia(v); } }),
            button("ابدأ المسح", "#5865f2", () => start()),
            button("وقف المسح", "#da373c", () => { running = false; })
        );
    }

    return {
        onLoad() {},
        onUnload() { running = false; },
        settings: Settings
    };
})()
