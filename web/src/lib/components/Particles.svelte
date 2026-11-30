<script lang="ts">
  import { onMount } from 'svelte';

  /* Bubbles, stars or embers behind the page (three of the animated themes). Made in the browser
   * only, each with its own size, place and pace; none when the visitor wants less motion. */
  let { kind, count }: { kind: 'bubble' | 'star' | 'ember'; count: number } = $props();

  const CONTAINER = { bubble: 'bubble-container', star: 'stars-container', ember: 'ember-container' };
  let particles = $state<number[]>([]);
  onMount(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      particles = Array.from({ length: Math.min(count, 300) }, (_, i) => i);
  });

  const random = (from: number, to: number) => from + Math.random() * (to - from);

  // Set through the element's style object, not a style attribute: the CSP allows only the former.
  function place(node: HTMLElement): void {
    const size = kind === 'bubble' ? random(8, 28) : kind === 'star' ? random(1, 3.5) : random(2, 6);
    node.style.width = node.style.height = `${size}px`;
    node.style.left = `${random(0, 100)}%`;
    if (kind === 'star') node.style.top = `${random(0, 100)}%`;
    node.style.animationDuration = `${kind === 'bubble' ? random(8, 20) : kind === 'star' ? random(2, 6) : random(4, 12)}s`;
    node.style.animationDelay = `${random(0, kind === 'star' ? 4 : 8)}s`;
  }
</script>

<div class="particles {CONTAINER[kind]}" aria-hidden="true">
  {#each particles as particle (particle)}
    <div class="particle {kind}" use:place></div>
  {/each}
</div>
