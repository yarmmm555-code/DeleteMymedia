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

    let items = [], channel, API, refresh = () => {};
    const update = () => refresh();
    const fmt = t => {
        const d = new Date(t), p = n => String(n).padStart(2, "0");
        return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} - ${p(d.getHours())}:${p(d.getMinutes())}`;
    };

    async function remove() {
        if (running) return toast("شغال من قبل");
        running = true;
        for (const item of items) {
            if (!running) break;
            if (item.status === "deleted") continue;
            try {
                await request(() => API.del({ url: `/channels/${channel}/messages/${item.id}` }));
                if (!running) break;
                item.status = "deleted";
            } catch (e) {
                item.status = "failed";
                item.error = `${e?.status ?? ""} ${e?.body?.message ?? e?.message ?? ""}`;
            }
            update();
            await sleep(1500);
        }
        running = false;
        update();
        toast("انتهى المسح");
    }

    function confirm() {
        const left = items.filter(i => i.status !== "deleted").length;
        if (!left) return toast("ابحث أول");
        RN.Alert.alert("تأكيد المسح", `بيتمسح ${left} رسالة نهائياً.`, [
            { text: "إلغاء", style: "cancel" },
            { text: "امسح", style: "destructive", onPress: () => remove() }
        ]);
    }

    async function start() {
        if (running) return toast("شغال من قبل");
        API = null;
        channel = findByStoreName("ChannelStore").getDMFromUserId((storage.userId || "").trim());
        const me = findByStoreName("UserStore").getCurrentUser().id;
        const word = normalize((storage.word || "").trim());
        const media = storage.media ?? true;
        if (!channel) return toast("ما لقيت الخاص، تأكد من الـID وافتح المحادثة");
        if (!word && !media) return toast("اكتب كلمة أو فعّل الميديا");

        running = true;
        toast("جاري الفحص...");
        items = [];
        update();
        let before;
        try {
            // يجرب أكثر من مكان لأن اسمه يختلف بين إصدارات ديسكورد
            const candidates = [
                () => findByProps("HTTP")?.HTTP,
                () => findByProps("getAPIBaseURL", "get"),
                () => findByProps("get", "post", "put", "patch", "del")
            ];
            let lastError = new Error("ما لقيت وحدة الطلبات");
            for (const pick of candidates) {
                const c = pick();
                if (!c?.get || !c?.del) continue;
                try {
                    await c.get({ url: `/channels/${channel}/messages?limit=1` });
                    API = c;
                    break;
                } catch (e) { lastError = e; }
            }
            if (!API) throw lastError;
            while (running) {
                const res = await request(() => API.get({
                    url: `/channels/${channel}/messages?limit=100${before ? `&before=${before}` : ""}`
                }));
                const list = res?.body ?? [];
                for (const m of list) {
                    if (m.author.id === me && [0, 19].includes(m.type) &&
                        ((media && hasMedia(m)) || (word && normalize(m.content).includes(word))))
                        items.push({ id: m.id, content: m.content, time: m.timestamp, files: m.attachments?.length ?? 0 });
                }
                if (list.length < 100) break;
                before = list[list.length - 1].id;
                await sleep(1000);
            }
        } catch (e) {
            running = false;
            return RN.Alert.alert("فشل الفحص", `${e?.status ?? ""} ${e?.body?.message ?? e?.message ?? e}`);
        }
        const stopped = !running;
        running = false;
        update();
        toast(stopped ? "توقف الفحص" : `لقيت ${items.length} رسالة`);
    }

    function Settings() {
        const h = React.createElement;
        const [media, setMedia] = React.useState(storage.media ?? true);
        const [, setTick] = React.useState(0);
        React.useEffect(() => {
            refresh = () => setTick(t => t + 1);
            return () => { refresh = () => {}; };
        }, []);
        const row = i => h(RN.View, {
            key: i.id,
            style: { borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 8, borderColor: i.status ? "#da373c" : "#888" }
        },
            h(RN.Text, { style: { color: i.status === "deleted" ? "#da373c" : "#888", fontSize: 15 } },
                i.content || `(مرفقات: ${i.files})`),
            h(RN.Text, { style: { color: "#888", fontSize: 12, marginTop: 4 } }, fmt(i.time)),
            i.status && h(RN.Text, { style: { color: "#da373c", fontSize: 13 } },
                i.status === "deleted" ? "انحذف" : `فشل ${i.error}`)
        );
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
            button("بحث", "#5865f2", () => start()),
            button("امسح النتائج", "#da373c", confirm),
            button("وقف", "#4e5058", () => { running = false; }),
            items.map(row),
            h(RN.View, { style: { height: 60 } })
        );
    }

    return {
        onLoad() {},
        onUnload() { running = false; },
        settings: Settings
    };
})()
