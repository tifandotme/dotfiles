# kanata

`kanata.kbd` is the only definition of the MacBook built-in keyboard layout. The `tifandotme/keys` README draws its cheatsheet from the installed copy, so after you change the layout, run `chezmoi apply`, then redraw it:

```sh
cd ~/projects/personal/keys && vp run macbook
```

Commit and push the new picture in that repo. Its script covers simple remaps and one hold layer; if it rejects the config, update `src/kanata.ts` there.
