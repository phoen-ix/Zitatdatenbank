<script lang="ts" module>
  const PATHS = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    copy: 'M9 9h10v11H9zM5 15V4h10',
    share: 'M4 13v7h16v-7M12 3v12M8 7l4-4 4 4',
    heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    check: 'M5 12l5 5L20 7',
    external: 'M14 4h6v6M20 4l-9 9M18 13v7H4V6h7',
    pause: 'M8 5v14M16 5v14',
    play: 'M7 5l12 7-12 7z',
  } as const;

  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, filled = false }: { name: IconName; filled?: boolean } = $props();
</script>

<svg class="icon" class:filled viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>

<style>
  .filled {
    fill: currentColor;
  }
</style>
