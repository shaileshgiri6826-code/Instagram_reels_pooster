<script>
  // GTA मेन्यू स्टाइल क्लिक साउंड फंक्शन
  function playGtaClick() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      // शार्प और छोटा क्लिक साउंड
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1100, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.05);
    } catch (e) {
      // ऑडियो ब्लॉक होने पर साइलेंट इग्नोर
    }
  }

  // पेज के सभी बटन्स पर क्लिक साउंड अपने आप जोड़ें
  document.addEventListener('click', function (e) {
    const target = e.target.closest('button, a, .btn, [role="button"], input[type="submit"], input[type="button"]');
    if (target) {
      playGtaClick();
    }
  });
</script>
