class VoiceMeter extends AudioWorkletProcessor {
  constructor(){super();this.sum=0;this.count=0}
  process(inputs){
    const channel=inputs[0]&&inputs[0][0];
    if(channel)for(const v of channel){this.sum+=v*v;this.count++}
    if(this.count>=sampleRate/30){
      this.port.postMessage(Math.sqrt(this.sum/this.count));this.sum=0;this.count=0;
    }
    return true;
  }
}
registerProcessor('voice-meter',VoiceMeter);
