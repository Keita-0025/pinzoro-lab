export const HIP_INTRO_SKSL = `
uniform shader image;
uniform float2 resolution;
uniform float4 imageRect;
uniform float2 tapNorm;
uniform float2 spotCenterNorm;
uniform float spotRadiusNorm;
uniform float timeSec;
uniform float ambientLight;
uniform float crimsonFlash;
uniform float teaseBoost;
uniform float jiggleAmp;
uniform float jiggleElapsedSec;
uniform float hipScale;
uniform float hipTiltRad;
uniform float rippleProgress;
uniform float rippleOpacity;
uniform float entryFade;

half4 main(float2 fragCoord) {
  float2 safeRes = max(resolution, float2(1.0, 1.0));
  float2 screenUv = fragCoord / safeRes;

  float2 rectOrigin = imageRect.xy;
  float2 rectSize = max(imageRect.zw, float2(1.0, 1.0));
  float2 rectCenter = rectOrigin + rectSize * 0.5;
  float2 spotPixel = rectOrigin + spotCenterNorm * rectSize;
  float spotRadiusPx = max(1.0, spotRadiusNorm * min(safeRes.x, safeRes.y) * 1.45);

  float spotDist = length((fragCoord - spotPixel) / float2(spotRadiusPx, spotRadiusPx * 1.15));
  float spotField = exp(-spotDist * spotDist * 1.65);

  float3 pitchBlack = float3(0.0275, 0.0118, 0.0196);
  float3 deepWine = float3(0.24, 0.024, 0.088);
  float3 hotCrimson = float3(0.56, 0.055, 0.175);
  float3 champagneGold = float3(0.96, 0.81, 0.56);

  float bgAura = spotField * (0.14 + teaseBoost * 0.42 + crimsonFlash * 0.65);
  float3 bgColor = pitchBlack + deepWine * bgAura + hotCrimson * (spotField * crimsonFlash * 0.35);

  float2 local = (fragCoord - rectCenter) / max(0.001, hipScale);
  float cs = cos(-hipTiltRad);
  float sn = sin(-hipTiltRad);
  float2 rotated = float2(
    local.x * cs - local.y * sn,
    local.x * sn + local.y * cs
  );
  float2 imgLocal = rotated + rectSize * 0.5;
  float2 uv = imgLocal / rectSize;

  float2 warpedPos = rectOrigin + imgLocal;
  if (uv.x >= -0.06 && uv.x <= 1.06 && uv.y >= -0.06 && uv.y <= 1.06) {
    float hipBandDelta = (uv.y - 0.56) / 0.24;
    float hipBand = exp(-(hipBandDelta * hipBandDelta));
    float2 fromTap = uv - tapNorm;
    float tapDist = length(fromTap);
    float tapFalloff = exp(-tapDist * tapDist * 5.2);

    float idleSway = timeSec > 0.0 ? sin(timeSec * 1.35 + uv.y * 3.1) * 0.0024 * hipBand : 0.0;
    float waveX = sin(jiggleElapsedSec * 29.0 - uv.y * 9.0 - tapDist * 12.0) * jiggleAmp;
    float waveY = cos(jiggleElapsedSec * 24.0 - tapDist * 14.0) * jiggleAmp * 0.48;
    float radialPulse = sin(jiggleElapsedSec * 25.0 - tapDist * 16.0) * jiggleAmp * 0.52 * tapFalloff;
    float2 radialDir = tapDist > 0.001 ? (fromTap / tapDist) : float2(0.0, 0.0);

    float2 offsetUv = float2(
      idleSway + waveX * (0.45 + 0.55 * hipBand),
      waveY * hipBand
    ) + radialDir * radialPulse;

    float edgeGuardX = smoothstep(0.0, 0.07, uv.x) * (1.0 - smoothstep(0.93, 1.0, uv.x));
    float edgeGuardY = smoothstep(0.0, 0.07, uv.y) * (1.0 - smoothstep(0.93, 1.0, uv.y));
    float edgeGuard = edgeGuardX * edgeGuardY;

    warpedPos = rectOrigin + (uv + offsetUv * edgeGuard) * rectSize;
  }

  half4 sampled = image.eval(warpedPos);
  float alpha = clamp(float(sampled.a), 0.0, 1.0);
  float3 color = bgColor;

  if (alpha > 0.002) {
    float3 albedo = clamp(float3(sampled.rgb) / max(alpha, 0.002), 0.0, 1.0);
    float luma = dot(albedo, float3(0.299, 0.587, 0.114));

    float spotlightMask = 1.0 - smoothstep(0.06, 1.38, spotDist);
    float baseReveal = ambientLight * (0.06 + 0.94 * spotlightMask);
    float flashReveal = crimsonFlash * (0.42 + 0.58 * spotlightMask);
    float reveal = clamp(baseReveal + flashReveal, 0.0, 0.96);

    float specBase = clamp((luma - 0.44) / 0.56, 0.0, 1.0);
    float specularGlint = specBase > 0.0 ? pow(specBase, 2.1) : 0.0;
    float verticalContourMask = smoothstep(0.20, 0.36, uv.y) * (1.0 - smoothstep(0.68, 0.84, uv.y));
    float contourSilhouette = smoothstep(0.05, 0.42, alpha)
      * (1.0 - smoothstep(0.42, 0.92, alpha))
      * verticalContourMask;

    float3 darkTinted = albedo * (0.025 + reveal * 0.88);
    float3 crimsonRim = hotCrimson * (
      contourSilhouette * (0.46 + teaseBoost * 0.85 + crimsonFlash * 0.88)
      + spotlightMask * (0.10 + crimsonFlash * 0.24)
    );
    float3 goldSparkle = champagneGold * specularGlint * (
      0.18 + spotlightMask * 0.22 + teaseBoost * 0.34 + crimsonFlash * 0.36
    );

    float3 litSubject = darkTinted + crimsonRim + goldSparkle;
    color = mix(bgColor, litSubject, alpha * entryFade);
  }

  if (rippleOpacity > 0.002) {
    float2 tapPixel = rectOrigin + tapNorm * rectSize;
    float tapPxDist = length(fragCoord - tapPixel);
    float ringRadius = 18.0 + rippleProgress * min(safeRes.x, safeRes.y) * 0.46;
    float ringDelta = (tapPxDist - ringRadius) / 4.5;
    float ringBand = exp(-(ringDelta * ringDelta));
    float3 ringTint = mix(hotCrimson, champagneGold, 0.62);
    color += ringTint * ringBand * rippleOpacity;
  }

  float vigDist = length((screenUv - float2(0.5, 0.5)) * float2(1.25, 1.05));
  float edgeVignette = 1.0 - smoothstep(0.35, 1.05, vigDist);
  color *= 0.86 + 0.14 * edgeVignette;

  return half4(half3(clamp(color, 0.0, 1.0)), 1.0);
}
`;
