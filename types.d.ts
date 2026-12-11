// svg (and other file-loader assets) resolve to a hashed url at build time (based-cli skill)
declare module '*.svg' {
  const url: string
  export default url
}

// css is a side-effect import — esbuild bundles it into the app's css output, no value
declare module '*.css'
