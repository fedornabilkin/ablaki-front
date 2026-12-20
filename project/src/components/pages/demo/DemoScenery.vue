<template lang="pug">
defs
  linearGradient#demo-sea(x2="0" y2="1")
    stop(stop-color="#203d52")
    stop(offset="1" stop-color="#102839")
  linearGradient#demo-sky(x2="0" y2="1")
    stop(stop-color="#25324d")
    stop(offset=".65" stop-color="#c57854")
    stop(offset="1" stop-color="#ffc16a")
  radialGradient#demo-fire
    stop(stop-color="#ff921d" stop-opacity=".65")
    stop(offset="1" stop-color="#ff7419" stop-opacity="0")
  g#demo-pine
    ellipse(rx="24" ry="8" fill="#121e1c" opacity=".44")
    path(d="M-4 0v-22h8V0z" fill="#59412a")
    path(d="M0-78l-17 33 8-2-15 24 11-2-16 14Q0 3 29-11L13-25l11 2L9-47l8 2Z" fill="#15322b")
    path(d="M0-78l-17 33 9-5-16 26 15-6-20 19 24-6 7-14-6 3 6-18-5 2 6-16Z" fill="#347050")
    path(d="M0-78l-17 33 10-9 5-12 6 2Z" fill="#7fa557")
    path(d="M-9-41l-15 17 10-4 9-13ZM-13-24l-15 13 11-4 8-9z" fill="#55874d")
  g#demo-rock
    path(d="M-47 0l14-42 32-27 32 12L49-3 19 8-24 6Z" fill="#343940")
    path(d="M-47 0l14-42 32-27 32 12L9-44-11-6Z" fill="#797771")
    path(d="M-33-42l32-27 32 12L9-44Z" fill="#b0a089")
    path(d="M9-44L31-57 46-9 29-6Z" fill="#555657")
    path(d="M-25-10L-12-36 3-37-4-27-13-25Z" fill="#97928b")
  g#demo-cabin
    ellipse(rx="77" ry="18" fill="#101315" opacity=".43")
    path(d="M-57-65L2-48V9L-57-7Z" fill="#733d24")
    path(d="M2-48L53-69V-8L2 9Z" fill="#4a2c22")
    path(d="M-57-52L2-37M-57-40L2-25M-57-28L2-13M-57-16L2-1M2-37L53-56M2-23L53-42M2-9L53-27" fill="none" stroke="#2f211e" stroke-width="3")
    path(d="M-65-57L-28-109 37-89 2-36Z" fill="#a24b24" stroke="#37251e" stroke-width="4")
    path(d="M2-36L37-89 65-55 54-57 35-71 16-39Z" fill="#592e20")
    path(d="M-65-57L-28-109 37-89 64-54M-65-57L2-36 37-89" stroke="#f59a46" stroke-linejoin="round" stroke-width="5" fill="none")
    path(d="M-39-95L27-75M-48-82L18-62M-57-70L10-50" stroke="#da6b2e" stroke-width="5")
    path(d="M17 3v-34l17-7V-3Z" fill="#281e1a")
    path(d="M-43-39L-17-32V-12L-43-20Z" stroke="#402519" stroke-width="4" fill="#ffc358")
    path(d="M-30-35v20M-43-30l25 7" stroke="#803e1b" stroke-width="3")
    path(d="M-6-88v-24h13v30" fill="#4f4240")
    path(d="M-9-112H10" stroke="#cab49d" stroke-width="5")
    path(d="M0-119q-1-12 16-17t7-22" fill="none" stroke="#ffedd1" opacity=".36" stroke-linecap="round" stroke-width="8")
  g#demo-crate
    rect(x="-15" y="-28" width="30" height="28" fill="#805132" stroke="#462f25" stroke-width="3")
    path(d="M-13-26L13-2M-13-2L13-26M-15-28H15" stroke="#d79d52" stroke-width="4")
  g#demo-torch
    circle(r="66" fill="url(#demo-fire)")
    path(d="M0 0v13" stroke="#553821" stroke-width="5")
    path(d="M-5 1L0-17 6-4 3 3H-4Z" fill="#ffb63c")
    path(d="M-3 0L1-10 3 1Z" fill="#fff2a1")
  g#demo-ore
    path(d="M0 0l-9-26 6-10 8 8L9-3M-2 0L-22-12-21-19-12-18 7-2M4-3l11-19 9 2-4 12-10 8Z" fill="#f69743" stroke="#793c22" stroke-width="2")
    path(d="M-3-31l6 18M-19-16l8 6M18-19l-4 10" stroke="#ffdd8e" stroke-width="3")
  g#demo-flag
    path(d="M0 0V-72" stroke="#43281a" stroke-width="5")
    path(d="M1-70L43-61 26-51 40-40 1-47Z" fill="#ff7819")
    path(d="M9-62L19-55 9-54Z" fill="#ffe1a3")
  g#demo-isle
    path(d="M-147-16L-106-66-43-77 11-62 60-72 132-42 158 10 119 50 39 61-28 55-72 61-133 24Z" fill="#287785" stroke="#43929a" stroke-width="3")
    path(d="M-132-14L-96-52-43-66 16-46 60-58 126-34 140 8 108 39 29 47-31 38-73 47-117 21Z" fill="#d1a569")
    path(d="M-118-18L-98-44-39-64 8-45 60-55 108-34 117 6 79 21 28 31-37 21-71 35-112 6Z" fill="#536e41")
    path(d="M-118-18L-98-44-39-64 8-45 60-55 108-34 92-8 43-2-35-9-75 7Z" fill="#73904e")
    path(d="M-18 52L-18 13H12V52" fill="#af7644" stroke="#513527" stroke-width="4")
    path(d="M-21 25H14M-21 39H14M-21 52H14" stroke="#80512d" stroke-width="4")
  g#demo-ship
    ellipse(rx="30" ry="9" fill="#0c2532")
    path(d="M-30-12H29L13 3H-19Z" fill="#92502a" stroke="#402b23" stroke-width="3")
    path(d="M-3-13V-60" stroke="#63452b" stroke-width="4")
    path(d="M-6-57L-27-17H-6Z" fill="#ff8728")
    path(d="M0-55Q28-39 24-19H0Z" fill="#f8e6bf")
</template>
