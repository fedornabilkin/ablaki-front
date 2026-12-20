<script setup lang="ts">
import DemoScenery from './DemoScenery.vue';
import type { Variant, Resource } from '@/entities/demo/node';
defineProps<{ variant: Variant; house: boolean; port?: Resource; sailed: number }>();

// Fixed scenery keeps landmarks under the same buttons at every viewport width.
function forest(left: number, top: number, count: number, step: number) {
  return Array.from({ length: count }, (_, i) =>
    `translate(${left + step * i} ${top + i * 27 % 37}) scale(${0.65 + (i * 13 % 21) / 40})`);
}
const border = [...forest(-5, 65, 27, 31), ...forest(0, 94, 19, 44),
  ...forest(-10, 178, 4, 28), ...forest(0, 367, 6, 32), ...forest(-5, 420, 10, 29),
  ...forest(665, 352, 6, 29), ...forest(565, 415, 10, 29)];
const groves = [...forest(41, 118, 5, 30), ...forest(80, 148, 3, 34)];
const waves = Array.from({ length: 64 }, (_, i) => `translate(${i * 309 % 795} ${i * 203 % 438}) scale(${0.4 + (i % 5) / 6})`);
</script>
<template lang="pug">
svg.landscape(viewBox="0 0 800 440" aria-hidden="true" focusable="false")
  demo-scenery
  g(v-if="variant === 'settlement'")
    rect(width="800" height="440" fill="url(#demo-ground)")
    rect(width="800" height="440" fill="url(#demo-grass)")
    path(d="M220-32Q230 79 328 118T358 278Q313 337 188 343T-29 414" stroke="#303d30" stroke-width="77" fill="none")
    path(d="M220-32Q230 79 328 118T358 278Q313 337 188 343T-29 414" stroke="#36747a" stroke-width="61" fill="none")
    path(d="M217-32Q227 79 325 118T355 278Q310 337 185 343T-32 414" stroke="#6bafa8" stroke-dasharray="30 14 62 70" stroke-width="3" fill="none")
    path(d="M-15 231Q137 272 203 207T395 178T630 159M793 304Q693 274 579 307T387 362Q312 398 360 461M473 53Q470 147 496 192T472 335" fill="none" stroke="#a68b59" stroke-width="31" stroke-linecap="round")
    path(d="M-15 231Q137 272 203 207T395 178T630 159M793 304Q693 274 579 307T387 362Q312 398 360 461M473 53Q470 147 496 192T472 335" fill="none" stroke="#c6a575" stroke-dasharray="15 18 37" stroke-width="3")
    use(v-for="tree in border" :key="tree" href="#demo-pine" :transform="tree")
    g(transform="translate(378 179) rotate(-8)")
      rect(x="-57" y="-25" width="114" height="52" fill="#533c2a")
      rect(v-for="i in 10" :key="i" :x="-66+i*11" y="-21" width="9" height="43" fill="#c18d53")
    use(href="#demo-cabin" transform="translate(156 144) scale(.8)")
    use(v-for="i in 3" :key="i" href="#demo-crate" :transform="'translate('+(184+i*25)+' 151) scale(.8)'")
    use(href="#demo-rock" transform="translate(636 101) scale(1.34)")
    use(href="#demo-rock" transform="translate(574 124) scale(.9)")
    use(href="#demo-rock" transform="translate(690 131) scale(.87)")
    use(href="#demo-ore" transform="translate(638 112)")
    use(href="#demo-cabin" transform="translate(569 264) scale(.86)")
    use(href="#demo-flag" transform="translate(619 268)")
    use(href="#demo-pine" transform="translate(714 237) scale(1.37)")
    use(href="#demo-pine" transform="translate(105 330) scale(1.3)")
    use(href="#demo-pine" transform="translate(193 298)")
    use(href="#demo-torch" transform="translate(508 267)")
    use(v-if="house" href="#demo-cabin" transform="translate(417 342)")
    g(v-else)
      path(d="M337 310L419 276 492 308 414 349Z" fill="#48351fcc" stroke="#ffcd75" stroke-width="4" stroke-dasharray="10 6")
      use(href="#demo-flag" transform="translate(414 314) scale(.82)")
  g(v-else-if="variant === 'workshop'")
    rect(width="800" height="184" fill="url(#demo-sky)")
    circle(cx="536" cy="85" r="44" fill="#ffda91")
    path(d="M0 88L92 48 215 137 407 25 506 117 647 68 800 125V177H0Z" fill="#5c4850")
    path(d="M320 75L407 25 451 66 406 52 388 62 386 52Z" fill="#e1af87")
    path(d="M0 130L162 71 309 140 375 104 525 141 709 76 800 98V179H0Z" fill="#283a3b")
    use(v-for="tree in [...groves, ...forest(661, 115, 5, 33)]" :key="tree" href="#demo-pine" :transform="tree")
    use(href="#demo-cabin" transform="translate(578 169) scale(.78)")
    path(d="M0 169H224V152H357V180H477V166H800V440H0Z" fill="#332631")
    path(d="M0 169H224V152H357V180H477V166H800" stroke="#83a059" stroke-width="14" fill="none")
    path(d="M0 218H318L349 250H0ZM0 312H55L109 279H278L351 330H519L626 320 800 370V440H0ZM476 194H800V245H511Z" fill="#51353a")
    path(d="M358 177V229L315 266 175 269 113 312 77 342 128 395H435L467 353 538 341 578 303H800V233H538L502 263 445 265V177Z" fill="#161925" stroke="#231b27" stroke-width="11")
    path(d="M87 374H448V345L558 324 578 300H800" stroke="#ae734c" stroke-width="6" fill="none")
    path(d="M383 175V367M419 175V367M353 214H447M311 279V373M156 295V374M132 290H349M516 269L580 229H724M559 240V310M705 231V299" stroke="#86503a" stroke-width="12" fill="none")
    path(d="M383 183V370M419 183V370M141 287H342M576 225H731" stroke="#ce9160" stroke-width="4" fill="none")
    path(v-for="i in 10" :key="i" :d="'M381 '+(i*18+170)+'h40'" stroke="#c49563" stroke-width="6")
    use(href="#demo-rock" transform="translate(207 352) scale(.62)")
    use(href="#demo-ore" transform="translate(205 335) scale(1.4)")
    use(href="#demo-ore" transform="translate(259 337) scale(1.15)")
    use(v-for="i in 5" :key="i" href="#demo-ore" :transform="'translate('+(447+i*60)+' '+(411-i%2*15)+') scale(.58)'")
    use(href="#demo-torch" transform="translate(313 311)")
    use(href="#demo-torch" transform="translate(561 261)")
    use(href="#demo-torch" transform="translate(706 251)")
    use(href="#demo-crate" transform="translate(746 291)")
  g(v-else)
    rect(width="800" height="440" fill="url(#demo-sea)")
    path(d="M0 238C221 150 333 271 426 114S690 32 800 0M-21 250C237 167 341 290 439 118S705 45 818 11M-68 400C81 219 193 411 314 282S528 158 780 382" fill="none" stroke="#408496" stroke-width="2" opacity=".33")
    path(v-for="wave in waves" :key="wave" :transform="wave" d="M0 0q6 6 12 0t12 0" fill="none" stroke="#5d9ba4" stroke-width="2" opacity=".55")
    path(d="M168 196L374 292 648 159" stroke="#f3c490" stroke-width="3" stroke-dasharray="7 9" opacity=".86" fill="none")
    use(href="#demo-isle" transform="translate(162 130) scale(.97)")
    use(v-for="tree in groves" :key="tree" href="#demo-pine" :transform="tree")
    use(href="#demo-cabin" transform="translate(204 138) scale(.63)")
    use(href="#demo-isle" transform="translate(642 108) scale(.86)")
    use(href="#demo-rock" transform="translate(635 92) scale(1.1)")
    use(href="#demo-rock" transform="translate(573 117) scale(.7)")
    use(href="#demo-cabin" transform="translate(695 116) scale(.62)")
    use(href="#demo-isle" transform="translate(378 343) scale(1.31)")
    use(href="#demo-cabin" transform="translate(362 350) scale(.84)")
    use(href="#demo-flag" transform="translate(453 362)")
    use(href="#demo-crate" transform="translate(428 343)")
    use(href="#demo-pine" transform="translate(263 329)")
    use(href="#demo-pine" transform="translate(300 355) scale(.87)")
    use(href="#demo-pine" transform="translate(501 345) scale(.8)")
    use.ship(href="#demo-ship" :x="374 + sailed * (port === 0 ? -206 : 274)" :y="273 - sailed * (port === 0 ? 77 : 114)")
</template>
<style scoped>
.landscape { display:block; width:100%; height:auto; }
@media (prefers-reduced-motion: no-preference) { .ship { transition: x 1s linear, y 1s linear; } }
</style>
